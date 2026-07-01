import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import GUI from 'lil-gui';

const CONFIG = {
    ballCount: 5,
    ballRadius: 1,
    stringLength: 6,
    spacing: 2,
    ballMass: 5,
    frameWidth: 26,
    frameHeight: 8,
    frameDepth: 4
};

let scene, camera, renderer, controls;
let balls = [];
let timeStep = 1 / 120;
let accumulator = 0;
let lastTime = performance.now();
let gravity = -9.82;
let pullCount = 1; 
let frameGroup; 
let pullAngle = 45; 
let gui;


function createFrame(scene) {

    frameGroup = new THREE.Group();
    
    const metallicMat = new THREE.MeshStandardMaterial({ 
        color: 0x8b6914,
        metalness: 0.95,  
        roughness: 0.25
    });

    const metallicMaterialForBase = new THREE.MeshStandardMaterial({ 
        color: 0x1A2A4A,
        metalness: 0.95,  
        roughness: 0.75
    });


    // Calculate frame width based on ball count
    const totalBallsWidth = (CONFIG.ballCount - 1) * CONFIG.spacing;
    const frameWidth = totalBallsWidth + 4; // Add padding on each side
    
    // Frame dimensions
    const barThickness = 0.2;
    const barDepth = 0.3;
    const frameHeight = CONFIG.frameHeight;
    const frameDepth = CONFIG.frameDepth;
    const topBarY = frameHeight / 2;
    const baseY = -frameHeight / 2 - 0.2;
    
    // === TOP BARS (Two parallel bars where strings attach) ===
    // Front top bar
    const topBarGeo = new THREE.CylinderGeometry(barThickness, barThickness, frameWidth, 8);
    const frontTopBar = new THREE.Mesh(topBarGeo, metallicMat);
    frontTopBar.rotation.z = Math.PI / 2; // Rotate to be horizontal
    frontTopBar.position.set(0, topBarY, frameDepth / 2 - 0.5);
 //   frontTopBar.castShadow = true;
 //   frontTopBar.receiveShadow = true;
    frameGroup.add(frontTopBar);
    
    // Back top bar
    const backTopBar = new THREE.Mesh(topBarGeo, metallicMat);
    backTopBar.rotation.z = Math.PI / 2;
    backTopBar.position.set(0, topBarY, -frameDepth / 2 + 0.5);
 //   backTopBar.castShadow = true;
 //   backTopBar.receiveShadow = true;
    frameGroup.add(backTopBar);
    
    // === VERTICAL POLES (4 corners) ===
    const poleGeo = new THREE.CylinderGeometry(0.2, 0.2, frameHeight, 16);
    const polePositions = [
        { x: -frameWidth/2 + 0.5, z: frameDepth/2 - 0.5 },
        { x: frameWidth/2 - 0.5, z: frameDepth/2 - 0.5 },
        { x: -frameWidth/2 + 0.5, z: -frameDepth/2 + 0.5 },
        { x: frameWidth/2 - 0.5, z: -frameDepth/2 + 0.5 }
    ];

    polePositions.forEach(pos => {
        const pole = new THREE.Mesh(poleGeo, metallicMat);
        pole.position.set(pos.x, 0, pos.z);
        frameGroup.add(pole);
    });
    

    const baseGeometry = new THREE.BoxGeometry(frameWidth + 1, 0.4, frameDepth + 1);
    const base = new THREE.Mesh(baseGeometry, metallicMaterialForBase);

    base.position.y = baseY;
    //base.castShadow = true;
    //base.receiveShadow = true;

    frameGroup.add(base);
    
    scene.add(frameGroup);
}

function createBallsAndStrings(scene) {

    const ballMaterial = new THREE.MeshStandardMaterial({
        color:  0x888888,
        metalness: 1,
        roughness: 0.1,
        clearcoat: 1.0, 
        clearcoatRoughness: 0.03,
    });


    const sphereGeo = new THREE.SphereGeometry(CONFIG.ballRadius, 32, 32);
    const totalWidth = (CONFIG.ballCount - 1) * CONFIG.spacing;
    const startX = -totalWidth / 2;
    
    // String attachment points on the bars
    const stringOffsetZ = CONFIG.frameDepth / 2 - 0.5; // Where the bars are in Z
    const pivotY = CONFIG.frameHeight / 2; // Top bar height

    for (let i = 0; i < CONFIG.ballCount; i++) {
        const x = startX + i * CONFIG.spacing;
        
        // Two pivot points (on front and back bars)
        const pivotFront = new THREE.Vector3(x, pivotY, stringOffsetZ);
        const pivotBack = new THREE.Vector3(x, pivotY, -stringOffsetZ);
        
        const y = pivotY - CONFIG.stringLength;
        
        // Single attachment point on top of ball
        const ballTopPoint = new THREE.Vector3(x, y + CONFIG.ballRadius, 0);

        // Ball State Object
        const state = {
            vx: 0,
            vy: 0,
            x: x,
            y: y,
            radius: CONFIG.ballRadius,
            mass: CONFIG.ballMass,
            pivotX: x,
            pivotY: pivotY,
            len: CONFIG.stringLength
        };

        // Visual Mesh
        const mesh = new THREE.Mesh(sphereGeo, ballMaterial);
     //   mesh.castShadow = true;
     //   mesh.receiveShadow = true;
        scene.add(mesh);

        // Front String (from front bar to top of ball)
        const lineGeoFront = new THREE.BufferGeometry().setFromPoints([
            pivotFront.clone(), 
            ballTopPoint.clone()
        ]);
        const lineMatFront = new THREE.LineBasicMaterial({ color: 0x665500 });
        const lineFront = new THREE.Line(lineGeoFront, lineMatFront);
        scene.add(lineFront);

        // Back String (from back bar to same top of ball)
        const lineGeoBack = new THREE.BufferGeometry().setFromPoints([
            pivotBack.clone(), 
            ballTopPoint.clone()
        ]);
        const lineMatBack = new THREE.LineBasicMaterial({ color: 0x665500 });
        const lineBack = new THREE.Line(lineGeoBack, lineMatBack);
        scene.add(lineBack);

        balls.push({ 
            mesh, 
            state, 
            lineFront,
            lineBack,
            pivotFront,
            pivotBack,
            stringOffsetZ
        });
    }
}

function updatePhysics(dt) {
    const g = gravity;
    
    // Store old positions for velocity recalculation
    const oldPositions = balls.map(b => ({ x: b.state.x, y: b.state.y }));
    
    // Update velocities and positions based on gravity
    for (let i = 0; i < balls.length; i++) {
        const b = balls[i].state;
        b.vy += g * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
    }

    // Perfect Elastic Collision Resolution
    for (let i = 0; i < balls.length - 1; i++) {
        const b1 = balls[i].state;
        const b2 = balls[i + 1].state;
        const minDist = b1.radius + b2.radius;
        const dx = b2.x - b1.x;
        const dy = b2.y - b1.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < minDist && dist > 0.0001) {
            const nx = dx / dist;
            const ny = dy / dist;

            const dvx = b1.vx - b2.vx;
            const dvy = b1.vy - b2.vy;
            const dvn = dvx * nx + dvy * ny;

            if (dvn > 0) {
                // Perfect elastic collision - swap normal components
                b1.vx -= dvn * nx;
                b1.vy -= dvn * ny;
                b2.vx += dvn * nx;
                b2.vy += dvn * ny;
            }

            // Separate overlapping balls
            const overlap = minDist - dist;
            const correctionX = (overlap * 0.5) * nx;
            const correctionY = (overlap * 0.5) * ny;
            b1.x -= correctionX;
            b1.y -= correctionY;
            b2.x += correctionX;
            b2.y += correctionY;
        }
    }

    // String Constraint - ENERGY CONSERVING (remove condition)
    for (let i = 0; i < balls.length; i++) {
        const b = balls[i].state;
        const dx = b.x - b.pivotX;
        const dy = b.y - b.pivotY;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > b.len) {
            const nx = dx / dist;
            const ny = dy / dist;

            // Force position back onto the string radius
            b.x = b.pivotX + nx * b.len;
            b.y = b.pivotY + ny * b.len;

            // Remove normal velocity component COMPLETELY (not just when > 0)
            const velDotNorm = b.vx * nx + b.vy * ny;
            b.vx -= velDotNorm * nx;
            b.vy -= velDotNorm * ny;
        }
    }
}


function createGUI() {
    // Remove old GUI if it exists
    if (gui) {
        gui.destroy();
    }
    
    // Create new GUI
    gui = new GUI({ title: 'Newton\'s Cradle Controls', width: 300 });
    
    // Ball count control
    gui.add(CONFIG, 'ballCount', 3, 15, 1).name('Number of Balls').onChange(() => {
        rebuildSimulation();
        createGUI();
    });
    
    // Gravity control
    gui.add({ gravity: gravity }, 'gravity', -30, -1, 0.5).name('Gravity').onChange((value) => {
        gravity = value;
    });
    
    // Pull count control
    gui.add({ pullCount: pullCount }, 'pullCount', 1, CONFIG.ballCount - 1, 1)
        .name('Balls to Pull')
        .onChange((value) => {
            pullCount = value;
        });
    
    // Pull angle control (NEW)
    gui.add({ pullAngle: pullAngle }, 'pullAngle', 1, 85, 1)
        .name('Pull Angle (degrees)')
        .onChange((value) => {
            pullAngle = value;
        });
    
    // Pull buttons
    const pullFolder = gui.addFolder('Pull Balls');
    pullFolder.add({ pullLeft: () => pullBalls('left') }, 'pullLeft').name('Pull from Left');
    pullFolder.add({ pullRight: () => pullBalls('right') }, 'pullRight').name('Pull from Right');
    
    // Reset button
    gui.add({ reset: resetSimulation }, 'reset').name('Reset Simulation');
}

function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;

    // Create initial GUI
    createGUI();

    // Mouse Drag Interaction
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let isDragging = false;
    let draggedBall = null;
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    renderer.domElement.addEventListener('mousedown', (event) => {
        if (event.button !== 0) return; 
        
        mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(balls.map(b => b.mesh));

        if (intersects.length > 0) {
            isDragging = true;
            controls.enabled = false; 
            draggedBall = balls.find(b => b.mesh === intersects[0].object);
            draggedBall.state.vx = 0;
            draggedBall.state.vy = 0;
        }
    });

    renderer.domElement.addEventListener('mousemove', (event) => {
        if (!isDragging || !draggedBall) return;

        mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        raycaster.setFromCamera(mouse, camera);
        const target = new THREE.Vector3();
        raycaster.ray.intersectPlane(plane, target);

        if (target) {
            const s = draggedBall.state;
            const dx = target.x - s.pivotX;
            const dy = target.y - s.pivotY;
            let angle = Math.atan2(dx, -dy);
            // Cap angle at 85 degrees
            angle = Math.max(-Math.PI * 85/180, Math.min(Math.PI * 85/180, angle));

            s.x = s.pivotX + CONFIG.stringLength * Math.sin(angle);
            s.y = s.pivotY - CONFIG.stringLength * Math.cos(angle);
            s.vx = 0;
            s.vy = 0;
        }
    });

    window.addEventListener('mouseup', () => {
        isDragging = false;
        draggedBall = null;
        controls.enabled = true;
    });
}

function pullBalls(side) {
    const maxAngle = Math.PI * pullAngle / 180; // Use the slider value instead of hardcoded 85°
    const totalWidth = (CONFIG.ballCount - 1) * CONFIG.spacing;
    const startX = -totalWidth / 2;
    
    if (side === 'left') {
        // Pull balls to the LEFT (negative angle)
        for (let i = 0; i < pullCount && i < balls.length; i++) {
            const angle = -maxAngle; // NEGATIVE for left
            const s = balls[i].state;
            s.x = s.pivotX + CONFIG.stringLength * Math.sin(angle);
            s.y = s.pivotY - CONFIG.stringLength * Math.cos(angle);
            s.vx = 0;
            s.vy = 0;
        }
    } else if (side === 'right') {
        // Pull balls to the RIGHT (positive angle)
        for (let i = 0; i < pullCount && i < balls.length; i++) {
            const idx = balls.length - 1 - i;
            const angle = maxAngle; // POSITIVE for right
            const s = balls[idx].state;
            s.x = s.pivotX + CONFIG.stringLength * Math.sin(angle);
            s.y = s.pivotY - CONFIG.stringLength * Math.cos(angle);
            s.vx = 0;
            s.vy = 0;
        }
    }
}

function resetSimulation() {
    const totalWidth = (CONFIG.ballCount - 1) * CONFIG.spacing;
    const startX = -totalWidth / 2;

    balls.forEach((b, index) => {
        const s = b.state;
        s.x = startX + index * CONFIG.spacing;
        s.y = CONFIG.frameHeight / 2 - CONFIG.stringLength;
        s.vx = 0;
        s.vy = 0;
    });
}

function rebuildSimulation() {
    // Remove old balls and strings
    balls.forEach(b => {
        scene.remove(b.mesh);
        scene.remove(b.lineFront);
        scene.remove(b.lineBack);
    });
    balls = [];
    
    // Remove old frame
    if (frameGroup) {
        scene.remove(frameGroup);
    }
    
    // Update pull count to not exceed new max
    pullCount = Math.min(pullCount, CONFIG.ballCount - 1);
    
    // Recreate everything
    createFrame(scene);
    createBallsAndStrings(scene);
}

function init() {
    const container = document.getElementById('canvas-container');
    
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1b2a);
    scene.fog = new THREE.Fog(0x0d1b2a, 20, 50);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 5, 18);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(
        new RoomEnvironment(),
        0.04
    ).texture;

    const ambient = new THREE.AmbientLight(0xffe4b5, 20);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xfff5e0, 15);
    dirLight.position.set(5, 12, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.bias = -0.001;
    scene.add(dirLight);
    
 
    const spotLight = new THREE.SpotLight(0xff8c00, 3);
    spotLight.position.set(-10, 10, -5);
    spotLight.lookAt(0,0,0);
    scene.add(spotLight);

    // Build Modules
    createFrame(scene);
    createBallsAndStrings(scene);
    setupControls();

    // Handle Resize
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Hide Loader & Start
    document.getElementById('loader').style.opacity = 0;
    setTimeout(() => document.getElementById('loader').remove(), 500);
    animate();
}

function animate() {
    requestAnimationFrame(animate);

    const currentTime = performance.now();
    let frameTime = (currentTime - lastTime) / 1000;
    lastTime = currentTime;

    if (frameTime > 0.1) frameTime = 0.1;

    accumulator += frameTime;

    while (accumulator >= timeStep) {
        updatePhysics(timeStep);
        accumulator -= timeStep;
    }

    // Sync Visuals with rotation
    balls.forEach(b => {
        b.mesh.position.set(b.state.x, b.state.y, 0);
        
        // Calculate direction to pivot for rotation
        const dx = b.state.x - b.state.pivotX;
        const dy = b.state.y - b.state.pivotY;
        const dz = 0;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        
        // Rotate ball to face pivot
        const upVector = new THREE.Vector3(-nx, -ny, -nz);
        const quaternion = new THREE.Quaternion();
        quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            upVector
        );
        b.mesh.setRotationFromQuaternion(quaternion);
        
        // Calculate attachment point on ball surface
        const attachX = b.state.x + (-nx * CONFIG.ballRadius);
        const attachY = b.state.y + (-ny * CONFIG.ballRadius);
        const attachZ = 0 + (-nz * CONFIG.ballRadius);


        // Update strings
        const fp = b.lineFront.geometry.attributes.position.array;
        fp[3] = attachX;
        fp[4] = attachY;
        fp[5] = attachZ;
        b.lineFront.geometry.attributes.position.needsUpdate = true;

        const bp = b.lineBack.geometry.attributes.position.array;
        bp[3] = attachX;
        bp[4] = attachY;
        bp[5] = attachZ;
        b.lineBack.geometry.attributes.position.needsUpdate = true;
    });

    controls.update();
    renderer.render(scene, camera);
}

init();


/**
 * forget about the shadows ,
 *  lets focus purely on the physics ,
 *  lets say i have 5 balls i lift one ball from the left ,
 *  then leave it ,
 *  when ball1 hit ball 2 i want the following to happen ,
 *  ball one stop completely , balls 2 to 4 do not move completely still ,
 * ball 5 get ejected to the right with the same speed and the same height of ball one ,
 *  so the balls just exchange speeds , 
 * with no loss in the speed , 
 * what is the new update physics function to achieve this . 
 * do not make thing complicated do not change other function unless it is super necessary 
 * */