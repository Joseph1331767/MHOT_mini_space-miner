export class DevPanel {
    constructor(ws) {
        this.ws = ws;
        this.panel = document.getElementById('dev-panel');
        this.scrollArea = document.getElementById('dev-scroll-area');
        this.exportBtn = document.getElementById('export-defaults');
        this.currentConfig = null;

        this.settingsDef = [
            {
                group: "Physics Core",
                settings: [
                    { path: "physics.drag", label: "Global Drag", min: 0.9, max: 1.0, step: 0.0001, desc: "1.0 is perpetual motion. Lower adds atmospheric drag." },
                    { path: "physics.angularDrag", label: "Angular Drag", min: 0.9, max: 1.0, step: 0.0001, desc: "Controls how long the ship keeps spinning." },
                    { path: "physics.subSteps", label: "Physics Sub-steps", min: 1, max: 10, step: 1, desc: "Higher = more stable/stiff, but uses more CPU." },
                    { path: "physics.stiffness", label: "Tether Stiffness", min: 50, max: 2000, step: 10, desc: "How hard the tether pulls back." },
                    { path: "physics.tetherDamping", label: "Tether Damping", min: 0, max: 500, step: 1, desc: "Reduces oscillations in the tether chain." },
                    { path: "physics.hingeFriction", label: "Hinge Friction", min: 0, max: 200, step: 0.5, desc: "Resists orbital motion." }
                ]
            },
            {
                group: "Stabilization Params",
                settings: [
                    { path: "stabilization.minHookMass", label: "Min Hook Mass", min: 0.1, max: 5.0, step: 0.1, desc: "Light payloads act like this minimum mass." },
                    { path: "stabilization.emergencyDampFactor", label: "Emergency Damp", min: 1.0, max: 20.0, step: 0.5, desc: "Damping multiplier during high tension." },
                    { path: "stabilization.hingeFrictionScale", label: "Hinge Friction Scale", min: 10, max: 200, step: 5, desc: "Damping scaler for rotational stability." },
                    { path: "stabilization.brakingPower", label: "Braking Power", min: 100, max: 2000, step: 50, desc: "Force applied when counter-steering." },
                    { path: "stabilization.alignmentSpringStiffness", label: "Align Stiffness", min: 1000, max: 10000, step: 100, desc: "Force aligning ship to tether." },
                    { path: "stabilization.alignmentSpringDamping", label: "Align Damping", min: 50, max: 500, step: 10, desc: "Damping for the alignment spring." },
                    { path: "stabilization.sideSlipDamping", label: "Side-Slip Damping", min: 0.1, max: 10.0, step: 0.1, desc: "Resist sideways swinging." }
                ]
            },
            {
                group: "Ship & Controls",
                settings: [
                    { path: "ship.thrustImpulse", label: "Thrust Impulse", min: 1, max: 100, step: 1, desc: "Power of a single engine pulse." },
                    { path: "ship.torqueImpulse", label: "Torque Impulse", min: 0.05, max: 10.0, step: 0.05, desc: "How fast the ship rotates." }
                ]
            },
            {
                group: "Lighting & Visuals",
                settings: [
                    { path: "rendering.lightIntensity", label: "Light Intensity", min: 0, max: 2000000, step: 1000, desc: "Brightness of the ship's light." },
                    { path: "rendering.lightDecay", label: "Light Decay", min: 0, max: 5, step: 0.1, desc: "How fast light fades with distance." },
                    { path: "rendering.lightZ", label: "Light Height (Z)", min: 1, max: 40, step: 1, desc: "Height of the light above the ship plane." },
                    { path: "rendering.shadowCutoff", label: "Shadow Cutoff", min: -1.0, max: 1.0, step: 0.01, desc: "Shifts the shadow terminator. Higher = more dark side." },
                    { path: "rendering.shadowSoftness", label: "Shadow Softness", min: 0.01, max: 1.0, step: 0.01, desc: "Controls the blur of the shadow edge." },
                    { path: "rendering.virtualDist", label: "Virtual Light Dist", min: 1.0, max: 20.0, step: 0.5, desc: "Scale of the 'point light' effect for shading." },
                    { path: "rendering.bloomIntensity", label: "Bloom Intensity", min: 0, max: 5, step: 0.1, desc: "Overall glow strength." },
                    { path: "rendering.bloomThreshold", label: "Bloom Threshold", min: 0, max: 1.0, step: 0.01, desc: "Min brightness to trigger bloom." },
                    { path: "rendering.bloomRadius", label: "Bloom Radius", min: 0, max: 2.0, step: 0.05, desc: "Blur radius of the glow." },
                    { path: "rendering.trailVelocityDependence", label: "Trail Velocity Dep", min: 0, max: 5.0, step: 0.1, desc: "How much speed affects trail brightness." },
                    { path: "rendering.trailDensityDependence", label: "Trail Density Dep", min: 0, max: 5.0, step: 0.1, desc: "How much asteroid density affects trail brightness." },
                    { path: "rendering.trailScalar", label: "Trail Effect Scalar", min: 0, max: 10.0, step: 0.1, desc: "Overall trail brightness." },
                    { path: "rendering.dustRadiusScalar", label: "Dust Radius Scalar", min: 0.1, max: 5.0, step: 0.1, desc: "Scalar for the spawn ring of space dust." },
                    { path: "rendering.dustSizeScalar", label: "Dust Size Scalar", min: 0.1, max: 10.0, step: 0.1, desc: "Scale multiplier for tiny triangles." },
                    { path: "rendering.dustDensityScalar", label: "Dust Density Scalar", min: 0.1, max: 5.0, step: 0.1, desc: "Global density multiplier." },
                    { path: "rendering.dustGlintStrength", label: "Dust Glint Strength", min: 0.1, max: 10.0, step: 0.1, desc: "Brightness of the reflective glimmers." },
                    { path: "rendering.spotLightIntensity", label: "Spot Intensity", min: 0, max: 2000000, step: 5000, desc: "Brightness of the mouse-controlled beam." },
                    { path: "rendering.spotLightDecay", label: "Spot Decay", min: 0, max: 5, step: 0.1, desc: "How fast the spotlight beam fades with distance." },
                    { path: "rendering.spotLightFOV", label: "Spot FOV", min: 1, max: 90, step: 1, desc: "Angle of the spot light cone." },
                    { path: "rendering.spotLightRange", label: "Spot Range", min: 100, max: 10000, step: 100, desc: "Maximum distance of the spot beam." }
                ]
            },
            {
                group: "Battery & Efficiency",
                settings: [
                    { path: "ship.lightDrain", label: "Drain Rate", min: 0, max: 20, step: 0.5, desc: "Battery units drained per sec." },
                    { path: "ship.lightRecharge", label: "Recharge Rate", min: 0, max: 50, step: 1, desc: "Recharge per sec when thrusting." }
                ]
            },
            {
                group: "Asteroid Depth & Volumetrics",
                settings: [
                    { path: "rendering.heightStrength", label: "Surface Detail", min: 0, max: 2.0, step: 0.1, desc: "Strength of the procedural height map." },
                    { path: "rendering.sphereStrength", label: "Volumetric Roundness", min: 0, max: 2.0, step: 0.1, desc: "Strength of the base sphere mask." }
                ]
            },
            {
                group: "Audio Settings",
                settings: [
                    { path: "sound.master", label: "Master Volume", min: 0, max: 1.0, step: 0.05, desc: "Global volume multiplier." },
                    { path: "sound.radio", label: "Radio Vol", min: 0, max: 1.0, step: 0.05, desc: "Background radio chatter volume." },
                    { path: "sound.scanner", label: "Scanner Vol", min: 0, max: 1.0, step: 0.05, desc: "Asteroid composition audio volume." },
                    { path: "sound.thruster", label: "Thruster Vol", min: 0, max: 1.0, step: 0.05, desc: "Volume for engine pulses." },
                    { path: "sound.docking", label: "Docking Vol", min: 0, max: 1.0, step: 0.05, desc: "Volume for successful attachments." },
                    { path: "sound.collision", label: "Collision Vol", min: 0, max: 1.0, step: 0.05, desc: "Volume for ship/asteroid impacts." },
                    { path: "sound.dust", label: "Dust Vol", min: 0, max: 1.0, step: 0.05, desc: "Volume for micro-debris 'pings'." },
                    { path: "sound.dustStochasticity", label: "Dust Stochasticity", min: 0, max: 1.0, step: 0.05, desc: "Higher = more skipping (less noise)." },
                    { path: "sound.ambient", label: "Ambient Vol", min: 0, max: 1.0, step: 0.05, desc: "Volume for background radio static." },
                    { path: "sound.alarm", label: "Alarm Vol", min: 0, max: 1.0, step: 0.05, desc: "Volume for heavy rotation/damage alarms." }
                ]
            },
            {
                group: "Asteroid Field",
                settings: [
                    { path: "asteroid.spawnRadius", label: "Spawn Outer Radius", min: 1000, max: 15000, step: 100, desc: "How far away asteroids spawn." },
                    { path: "asteroid.innerSpawnRadius", label: "Spawn Inner Radius", min: 0, max: 5000, step: 100, desc: "Prevents asteroids popping in too close." },
                    { path: "asteroid.baseDensity", label: "Base Density", min: 10, max: 1000, step: 10, desc: "Target count at high distance." }
                ]
            },
            {
                group: "User Equipment",
                settings: [
                    { path: "equipment.scannerRange", label: "Scanner Range", min: 500, max: 10000, step: 100, desc: "Max distance for asteroid scanning." },
                    { path: "equipment.scannerFOV", label: "Scanner FOV", min: 5, max: 120, step: 1, desc: "Total angle of the scan cone." }
                ]
            },
            {
                group: "Diegetic Settings",
                settings: [
                    { path: "diegetic.cameraDistance", label: "Cam Distance", min: 0.01, max: 5.0, step: 0.01, desc: "Z-offset of the diegetic camera." },
                    { path: "diegetic.cameraHeight", label: "Cam Height", min: -1.0, max: 1.0, step: 0.01, desc: "Y-offset of the diegetic camera." },
                    { path: "diegetic.revealDistance", label: "Reveal Dist", min: 0.01, max: 5.0, step: 0.01, desc: "Distance when zoomed out (Ctrl+C)." },
                    { path: "diegetic.autoRotate", label: "Auto-Rotate", min: 0, max: 1, step: 1, desc: "Toggles 360 rotation of the device." },
                    { path: "diegetic.autoRotateSpeed", label: "Rotate Speed", min: 0, max: 10, step: 0.1, desc: "Degrees per frame (simulated)." }
                ]
            }
        ];

        this.onKeydown = (e) => {
            if (e.key === 'Tab') {
                e.preventDefault();
                this.panel.classList.toggle('hidden');
                if (!this.panel.classList.contains('hidden')) {
                    this.render();
                }
            }
        };
        window.addEventListener('keydown', this.onKeydown);

        this.collapsedGroups = new Set(this.settingsDef.map(g => g.group));

        this.onExportClick = () => this.exportConfig();
        this.exportBtn.addEventListener('click', this.onExportClick);
    }

    destroy() {
        window.removeEventListener('keydown', this.onKeydown);
        this.exportBtn.removeEventListener('click', this.onExportClick);
    }

    updateConfig(config) {
        this.currentConfig = config;
        if (!this.panel.classList.contains('hidden')) {
            this.render();
        }
    }

    render() {
        if (!this.currentConfig) return;
        if (this.panel.classList.contains('hidden')) return;

        this.scrollArea.innerHTML = '';

        this.settingsDef.forEach(groupDef => {
            const groupEl = document.createElement('div');
            groupEl.className = 'dev-group';
            if (this.collapsedGroups.has(groupDef.group)) {
                groupEl.classList.add('collapsed');
            }

            const header = document.createElement('h3');
            header.innerText = groupDef.group;
            header.onclick = () => {
                groupEl.classList.toggle('collapsed');
                if (groupEl.classList.contains('collapsed')) {
                    this.collapsedGroups.add(groupDef.group);
                } else {
                    this.collapsedGroups.delete(groupDef.group);
                }
            };
            groupEl.appendChild(header);

            const contentEl = document.createElement('div');
            contentEl.className = 'dev-group-content';

            groupDef.settings.forEach(s => {
                const val = this.getByPath(this.currentConfig, s.path);
                const settingEl = document.createElement('div');
                settingEl.className = 'dev-setting';
                settingEl.innerHTML = `
                    <div class="dev-setting-label">
                        <span>${s.label}</span>
                        <span class="dev-val">${val}</span>
                    </div>
                    <div class="dev-setting-desc">${s.desc}</div>
                    <input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${val}" data-path="${s.path}">
                `;

                const slider = settingEl.querySelector('input');
                const valDisplay = settingEl.querySelector('.dev-val');
                slider.addEventListener('input', (e) => {
                    const newV = parseFloat(e.target.value);
                    valDisplay.innerText = newV;
                    this.setByPath(this.currentConfig, s.path, newV);
                    this.sync();
                });

                contentEl.appendChild(settingEl);
            });

            groupEl.appendChild(contentEl);
            this.scrollArea.appendChild(groupEl);
        });
    }

    getByPath(obj, path) {
        return path.split('.').reduce((acc, part) => acc && acc[part], obj);
    }

    setByPath(obj, path, value) {
        const parts = path.split('.');
        const last = parts.pop();
        const target = parts.reduce((acc, part) => acc[part], obj);
        if (target) target[last] = value;
    }

    sync() {
        if (this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({
                type: 'updateConfig',
                config: this.currentConfig
            }));
        }
    }

    exportConfig() {
        if (!this.currentConfig) return;
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.currentConfig, null, 4));
        const downloadAnchorNode = document.createElement('a');
        downloadAnchorNode.setAttribute("href", dataStr);
        downloadAnchorNode.setAttribute("download", "config_export.json");
        document.body.appendChild(downloadAnchorNode);
        downloadAnchorNode.click();
        downloadAnchorNode.remove();
    }
}
