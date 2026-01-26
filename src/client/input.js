export class InputManager {
    constructor() {
        this.input = {
            forward: false, backward: false, left: false, right: false,
            rotLeft: false, rotRight: false, light: false, shoot: false,
            ctrl: false, power: 0.5, retrigger: 0,
            mousedown: false, mousePos: { x: 0, y: 0 },
            scanner: false
        };

        // THRUSTER-CENTRIC: W = rear thruster (backward action), S = front thruster (forward action)
        this.keyMap = {
            'w': 'backward', 's': 'forward', 'a': 'left', 'd': 'right',
            'q': 'rotLeft', 'e': 'rotRight', 'f': 'light', 'g': 'scanner',
            'z': 'dock', '1': 'shoot', '2': 'grapple', '3': 'tracker', 'x': 'winch',
            ' ': 'ping'
        };

        this.shiftHeld = false;
        this.autoPulseTimer = 0;
        this.AUTO_PULSE_INTERVAL = 100; // 10Hz

        this.onKeydown = (e) => this.handleKey(e, true);
        this.onKeyup = (e) => this.handleKey(e, false);
        this.onMousemove = (e) => {
            this.input.mousePos.x = e.clientX;
            this.input.mousePos.y = e.clientY;
        };
        this.onMousedown = (e) => {
            if (e.button === 0) { // Left click
                this.input.mousedown = true;
            }
        };
        this.onMouseup = (e) => {
            if (e.button === 0) {
                this.input.mousedown = false;
            }
        };

        window.addEventListener('keydown', this.onKeydown);
        window.addEventListener('keyup', this.onKeyup);
        window.addEventListener('mousemove', this.onMousemove);
        window.addEventListener('mousedown', this.onMousedown);
        window.addEventListener('mouseup', this.onMouseup);
    }

    destroy() {
        window.removeEventListener('keydown', this.onKeydown, true);
        window.removeEventListener('keyup', this.onKeyup);
        window.removeEventListener('mousemove', this.onMousemove);
        window.removeEventListener('mousedown', this.onMousedown);
        window.removeEventListener('mouseup', this.onMouseup);
    }

    handleKey(e, val) {
        if (e.repeat) return;
        const key = e.key.toLowerCase();

        if (key === 'shift') {
            this.shiftHeld = val;
            return;
        }

        if (key === 'control') {
            this.input.ctrl = val;
            return;
        }

        // BLOCK 'C' FROM GAME IF CTRL IS HELD (Diegetic Zoom)
        if (key === 'c' && (e.ctrlKey || this.input.ctrl)) {
            return;
        }

        if (key === ' ' || e.code === 'Space') {
            if (val) e.preventDefault(); // Prevent page scroll
            this.input.ping = val;
            return;
        }

        const action = this.keyMap[key];
        if (action) {
            // Prevent actions (like 'c' for cycle) if Ctrl is held (for zoom)
            if (this.input.ctrl) return;
            this.input[action] = val;
        }
    }

    update(dt) {
        // Handle Auto-Pulse (Shift)
        if (this.shiftHeld) {
            this.autoPulseTimer += dt * 1000;
            if (this.autoPulseTimer >= this.AUTO_PULSE_INTERVAL) {
                this.autoPulseTimer = 0;
                // Only pulse if some thrust is actually attempted
                if (this.input.forward || this.input.backward || this.input.left || this.input.right || this.input.rotLeft || this.input.rotRight) {
                    this.input.retrigger++;
                }
            }
        } else {
            this.autoPulseTimer = 0;
        }
    }

    getState() {
        return { ...this.input };
    }
}
