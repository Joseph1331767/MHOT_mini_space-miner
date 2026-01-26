export class Component {
    constructor() {
        this.type = this.constructor.name;
    }
}

export class Entity {
    constructor(id) {
        this.id = id;
        this.components = new Map();
    }

    addComponent(component) {
        this.components.set(component.type, component);
        return this;
    }

    getComponent(type) {
        return this.components.get(type);
    }

    hasComponent(type) {
        return this.components.has(type);
    }
}

export class TransformComponent extends Component {
    constructor(x = 0, y = 0, angle = 0, z = 0) {
        super();
        this.x = x;
        this.y = y;
        this.z = z;
        this.angle = angle;
        // 3D parameters for projectiles/attachments
        this.qx = 0;
        this.qy = 0;
        this.qz = 0;
        this.qw = 1;
    }
}

export class PhysicsComponent extends Component {
    constructor(mass = 1.0) {
        super();
        this.vx = 0;
        this.vy = 0;
        this.av = 0;
        this.mass = mass;
        this.radius = 15;
    }
}

export class ShipComponent extends Component {
    constructor() {
        super();
        this.score = 0;
        this.towing = null;
        this.lastInput = {};
        this.attachedAsteroidId = null;
        this.attachmentOffset = { x: 0, y: 0, angle: 0 };
        this.lastGrappleId = null; // For pairing grapples
    }
}

export class AsteroidComponent extends Component {
    constructor(layer = 1, assetIndex = 1) {
        super();
        this.layer = layer;
        this.assetIndex = assetIndex;
        this.zlusion = true;
        this.rollAngle = 0;
        this.rollSpeed = 0;
        this.grappleCount = 0;
        this.composition = null;
    }
}

export class CheckpointComponent extends Component {
    constructor(gapWidth = 200, scale = 1.0) {
        super();
        this.gapWidth = gapWidth;
        this.scale = scale;
        this.passed = false;
        this.capturedBy = null;
        this.towedBy = null;
        this.tetherLength = 200;
        this.nextInChain = null;
    }
}

export class LightComponent extends Component {
    constructor() {
        super();
        this.on = true;
        this.battery = 100;
        this.maxBattery = 100;
        this.drainRate = 5; // per second
        this.rechargeRate = 15; // per second (when thrusting)
    }
}

export class ProjectileComponent extends Component {
    constructor(ownerId) {
        super();
        this.ownerId = ownerId;
        this.lifetime = 10.0; // seconds
        this.damage = 0; // unused for now
    }
}

export class AttachmentComponent extends Component {
    constructor(attachedToId, initialLocalPos, localQuat) {
        super();
        this.attachedToId = attachedToId;
        this.initialLocalPos = initialLocalPos; // {x, y, z} in unrotated local space
        this.localQuat = localQuat; // THREE.Quaternion in unrotated local space
        this.orbitRadius = Math.sqrt(initialLocalPos.x ** 2 + initialLocalPos.y ** 2 + initialLocalPos.z ** 2);
        this.orbitHeight = initialLocalPos.z; // Current relative Z (updates every frame)
        this.attachTime = Date.now();
    }
}

export class GrappleComponent extends Component {
    constructor(ownerId) {
        super();
        this.ownerId = ownerId;
        this.pairedWith = null; // Entity ID of the other grapple in the pair
        this.cableConstraintId = null; // ID in the constraints array? No, constraints are objects.
        this.isWinching = false;
    }
}

export class TrackerComponent extends Component {
    constructor(ownerId) {
        super();
        this.ownerId = ownerId;
        this.createdAt = Date.now(); // For ordering in color gradient (oldest=blue, newest=red)
        this.isActive = false; // Becomes true once attached to asteroid
    }
}
