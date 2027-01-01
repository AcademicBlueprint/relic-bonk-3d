// Relic Bonk 3D v2.5.0 — Buffered Keyboard/Mouse/Gamepad Input Controller & FIFO Modal Queue

/**
 * FIFO queue preventing simultaneous Level-Up, Chest, and Secret Buff modals
 * from overwriting each other (fixes Bug B4).
 */
export function createModalQueue() {
  const items = [];
  return {
    push(modal) {
      if (modal) items.push(modal);
    },
    shift() {
      return items.length > 0 ? items.shift() : null;
    },
    peek() {
      return items.length > 0 ? items[0] : null;
    },
    clear() {
      items.length = 0;
    },
    get length() {
      return items.length;
    },
  };
}

export class InputController {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.keys = new Set();
    this.buffers = {
      jump: 0,
      dash: 0,
      attack: 0,
      parry: 0,
      slam: 0,
      interact: 0,
    };
    this._prevPadButtons = new Map();
    this._boundKeyDown = e => this._onKeyDown(e);
    this._boundKeyUp = e => this._onKeyUp(e);
    this._boundBlur = () => this.resetAll();
    this._boundVis = () => {
      if (typeof document !== 'undefined' && document.hidden) this.resetAll();
    };
    this._boundMouseDown = e => this._onMouseDown(e);
    this._boundContextMenu = e => {
      if (this.callbacks.isPlaying?.()) e.preventDefault();
    };
  }

  attach() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);
    window.addEventListener('blur', this._boundBlur);
    document.addEventListener('visibilitychange', this._boundVis);
    window.addEventListener('mousedown', this._boundMouseDown);
    window.addEventListener('contextmenu', this._boundContextMenu);
  }

  detach() {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
    window.removeEventListener('blur', this._boundBlur);
    document.removeEventListener('visibilitychange', this._boundVis);
    window.removeEventListener('mousedown', this._boundMouseDown);
    window.removeEventListener('contextmenu', this._boundContextMenu);
  }

  /**
   * Clears all held keys & pending buffers on blur, tab switch, or modal open (fixes Bug B5).
   */
  resetAll() {
    this.keys.clear();
    for (const k of Object.keys(this.buffers)) {
      this.buffers[k] = 0;
    }
    this.callbacks.onResetTouch?.();
  }

  bufferAction(name, windowSec = 0.14) {
    if (Object.prototype.hasOwnProperty.call(this.buffers, name)) {
      this.buffers[name] = windowSec;
    }
  }

  consume(name) {
    if (this.buffers[name] > 0) {
      this.buffers[name] = 0;
      return true;
    }
    return false;
  }

  _onKeyDown(e) {
    this.keys.add(e.code);
    const mode = this.callbacks.getMode?.();

    if (mode === 'playing') {
      if (e.code === 'Space') {
        e.preventDefault();
        this.bufferAction('jump');
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.bufferAction('dash');
      } else if (e.code === 'KeyJ') {
        this.bufferAction('attack');
      } else if (e.code === 'KeyQ') {
        this.bufferAction('parry');
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.bufferAction('slam');
      } else if (e.code === 'KeyE') {
        this.bufferAction('interact', 0.18);
      } else if (e.code === 'KeyR') {
        // Bug B6 fix: never instantly wipe a run; open confirmation in Pause menu
        this.callbacks.onRequestResetConfirm?.();
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        this.callbacks.onTogglePause?.();
      }
    } else if (mode === 'paused' || mode === 'owl' || mode === 'lore') {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.callbacks.onResumeFromModal?.();
      }
    } else if (mode === 'levelup' || mode === 'chest') {
      if (e.code === 'Digit1') this.callbacks.onPickUpgrade?.(0);
      else if (e.code === 'Digit2') this.callbacks.onPickUpgrade?.(1);
      else if (e.code === 'Digit3') this.callbacks.onPickUpgrade?.(2);
    }
  }

  _onKeyUp(e) {
    this.keys.delete(e.code);
  }

  _onMouseDown(e) {
    if (!this.callbacks.isPlaying?.()) return;
    if (e.target && e.target.closest && e.target.closest('button, .hud-panel, .overlay, #touch-controls')) {
      return;
    }
    if (e.button === 0) this.bufferAction('attack');
    else if (e.button === 2) this.bufferAction('parry');
  }

  /**
   * Polls keyboard, touch joystick, and Bluetooth Gamepad axes/buttons.
   */
  poll(dt, joyVec = { x: 0, y: 0 }) {
    for (const k of Object.keys(this.buffers)) {
      if (this.buffers[k] > 0) this.buffers[k] = Math.max(0, this.buffers[k] - dt);
    }

    let moveX = 0;
    let moveZ = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    if (Math.hypot(joyVec.x, joyVec.y) > 0.08) {
      moveX += joyVec.x;
      moveZ += joyVec.y;
    }

    // HTML5 Gamepad API (Bluetooth controllers on desktop & Android tablets)
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : null;
    if (pads) {
      for (const pad of pads) {
        if (!pad) continue;
        const ax = pad.axes[0] || 0;
        const ay = pad.axes[1] || 0;
        if (Math.hypot(ax, ay) > 0.16) {
          moveX += ax;
          moveZ += ay;
        }
        const edge = (idx) => {
          const pressed = Boolean(pad.buttons[idx]?.pressed);
          const key = `${pad.index}:${idx}`;
          const prev = this._prevPadButtons.get(key) || false;
          this._prevPadButtons.set(key, pressed);
          return pressed && !prev;
        };
        if (edge(0)) this.bufferAction('jump');     // A / Cross
        if (edge(1)) this.bufferAction('dash');     // B / Circle
        if (edge(2)) this.bufferAction('attack');   // X / Square
        if (edge(3) || edge(4)) this.bufferAction('parry'); // Y / LB
        if (edge(5)) this.bufferAction('interact', 0.18);   // RB
        if (edge(9)) this.callbacks.onTogglePause?.();      // Start
        break;
      }
    }

    return {
      moveX,
      moveZ,
      jumpBuffered: this.buffers.jump > 0,
      dashBuffered: this.buffers.dash > 0,
      attackBuffered: this.buffers.attack > 0,
      parryBuffered: this.buffers.parry > 0,
      slamBuffered: this.buffers.slam > 0,
      interactBuffered: this.buffers.interact > 0,
    };
  }
}
