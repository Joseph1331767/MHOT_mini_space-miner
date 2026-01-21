export class SnapshotManager {
    constructor() {
        this.snapshots = [];
        this.renderDelay = 100; // ms
    }

    addSnapshot(state, serverTime) {
        this.snapshots.push({ state, time: serverTime });
        // Keep buffer small
        if (this.snapshots.length > 20) {
            this.snapshots.shift();
        }
    }

    getInterpolatedState(renderTime) {
        if (this.snapshots.length < 2) return null;

        const targetTime = renderTime - this.renderDelay;

        // Find snapshots to interpolate between
        let i = 0;
        for (; i < this.snapshots.length - 2; i++) {
            if (this.snapshots[i + 1].time > targetTime) break;
        }

        const s0 = this.snapshots[i];
        const s1 = this.snapshots[i + 1];

        if (targetTime < s0.time) return s0.state;
        if (targetTime > s1.time) return s1.state;

        const alpha = (targetTime - s0.time) / (s1.time - s0.time);
        return this.interpolate(s0.state, s1.state, alpha);
    }

    interpolate(st0, st1, alpha) {
        const state = { ...st1 };

        state.ships = st1.ships.map(s1 => {
            const s0 = st0.ships.find(s => s.id === s1.id);
            if (!s0) return s1;
            return {
                ...s1,
                x: s0.x + (s1.x - s0.x) * alpha,
                y: s0.y + (s1.y - s0.y) * alpha,
                angle: this.lerpAngle(s0.angle, s1.angle, alpha),
                input: s1.input,
                light: s1.light ? { on: s1.light.on, battery: s0.light.battery + (s1.light.battery - s0.light.battery) * alpha } : null
            };
        });

        state.asteroids = st1.asteroids.map(a1 => {
            const a0 = st0.asteroids.find(a => a.id === a1.id);
            if (!a0) return a1;
            return {
                ...a1,
                x: a0.x + (a1.x - a0.x) * alpha,
                y: a0.y + (a1.y - a0.y) * alpha,
                a: this.lerpAngle(a0.a, a1.a, alpha)
            };
        });

        state.checkpoints = st1.checkpoints.map(c1 => {
            const c0 = st0.checkpoints.find(c => c.id === c1.id);
            if (!c0) return c1;
            return {
                ...c1,
                x: c0.x + (c1.x - c0.x) * alpha,
                y: c0.y + (c1.y - c0.y) * alpha
            };
        });

        return state;
    }

    lerpAngle(a, b, t) {
        let diff = b - a;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        return a + diff * t;
    }
}
