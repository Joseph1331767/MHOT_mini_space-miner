export class UIManager {
    constructor() {
        this.container = document.getElementById('ui-container');
        this.initHUD();
    }

    initHUD() {
        this.container.innerHTML = `
            <div class="retro-panel">
                <div class="stat-row">
                    <span class="label">BATTERY:</span>
                    <div class="bar-bg">
                        <div id="battery-bar" class="bar-fill"></div>
                    </div>
                </div>
                <div class="stat-row">
                    <span class="label">LIGHT:</span>
                    <span id="light-status" class="status-val">ON</span>
                </div>
                <div class="stat-row">
                    <span class="label">DIST:</span>
                    <span id="dist-val" class="status-val">0m</span>
                </div>
            </div>
        `;
        this.batteryBar = document.getElementById('battery-bar');
        this.lightStatus = document.getElementById('light-status');
        this.distVal = document.getElementById('dist-val');
    }

    update(state, localPlayerId) {
        if (!state) return;
        const localShip = state.ships.find(s => s.id === localPlayerId);
        if (localShip && localShip.light) {
            const batteryPercent = localShip.light.battery;
            this.batteryBar.style.width = `${batteryPercent}%`;

            if (batteryPercent < 20) {
                this.batteryBar.classList.add('low');
            } else {
                this.batteryBar.classList.remove('low');
            }

            this.lightStatus.textContent = localShip.light.on ? "ON" : "OFF";
            this.lightStatus.className = localShip.light.on ? "status-val active" : "status-val";

            const dist = Math.sqrt(localShip.x * localShip.x + localShip.y * localShip.y);
            this.distVal.textContent = `${Math.floor(dist)}m`;
        }
    }
}
