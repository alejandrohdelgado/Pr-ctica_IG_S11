import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as TWEEN from "@tweenjs/tween.js";
import AmmoFactory from "ammojs-typed";

let Ammo;

// ==========================================
// VARIABLES GLOBALES
// ==========================================
let scene, camera, renderer, controls;
let physicsWorld, transformAux;
const clock = new THREE.Clock();
const rigidBodies = [];
const bumpers = [];
const wallTargets = [];

// Audio (Web Audio API - Síntesis Arcade)
let audioCtx = null;

// Estado del juego
let score = 0;
let highScore = 2500;
let ballsLeft = 3;
let multiplier = 1;
let comboTimer = 0;
let gameOver = false;
let ballLostCooldown = false;

let ballMesh, ballBody;
let leftFlipperHinge, rightFlipperHinge;
let plungerMesh;
let plungerCharge = 0;
let isChargingPlunger = false;

// Compuerta antirretorno del carril de lanzamiento
let oneWayGateMesh, oneWayGateBody;
let isGateClosed = false;

// Spinner central giratorio
let spinnerMesh;
let spinnerCooldown = 0;

// Dianas móviles (TWEEN + cuerpos cinemáticos Ammo)
let movingTarget1Mesh, movingTarget1Body;
const movingTarget1Pos = { x: -3.4 };

let movingTarget2Mesh, movingTarget2Body;
const movingTarget2Pos = { x: 3.0 };

// Marcador 3D estilo recreativa (Backbox DMD)
let dmdCanvas, dmdCtx, dmdTexture;
let dmdBannerText = "LISTO PARA LANZAR";
let dmdBannerTimer = 0;

// Controles
const keys = { left: false, right: false, space: false };

// Grabación de vídeo (Tecla R)
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;

// Dimensiones de la mesa (Plano XZ)
const TABLE_W = 15;
const TABLE_L = 25;
const WALL_H = 1.4;
const BALL_RADIUS = 0.42;
const LANE_WIDTH = 1.4; // Carril derecho de lanzamiento

// ==========================================
// INICIALIZACIÓN DE AMMO.JS
// ==========================================
AmmoFactory().then((AmmoLib) => {
  Ammo = AmmoLib;
  initGraphics();
  initPhysics();
  createUI();
  buildPinballTable();
  createBackboxScoreboard();
  createMovingTargets();
  createSpinner();
  createFlippers();
  createPlunger();
  spawnBall();
  setupInputs();
  animate();
});

// ==========================================
// SISTEMA DE SONIDO SINTETIZADO (WEB AUDIO API)
// ==========================================
function ensureAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

// Efecto sonoro al perder una bola (caída tonal estilo arcade)
function playLoseLifeSound() {
  ensureAudioContext();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(460, now);
  osc.frequency.exponentialRampToValueAtTime(110, now + 0.55);

  gain.gain.setValueAtTime(0.28, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(now);
  osc.stop(now + 0.6);
}

// Efecto sonoro de Game Over (melodía descendente retro de 4 notas)
function playGameOverSound() {
  ensureAudioContext();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const notes = [
    { freq: 392.0, time: 0.0, dur: 0.22 },   // Sol4
    { freq: 369.99, time: 0.24, dur: 0.22 }, // Fa#4
    { freq: 349.23, time: 0.48, dur: 0.22 }, // Fa4
    { freq: 329.63, time: 0.72, dur: 0.75 }, // Mi4
  ];

  notes.forEach((n, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(n.freq, now + n.time);

    if (idx === notes.length - 1) {
      osc.frequency.linearRampToValueAtTime(n.freq * 0.88, now + n.time + n.dur);
    }

    gain.gain.setValueAtTime(0.2, now + n.time);
    gain.gain.exponentialRampToValueAtTime(0.001, now + n.time + n.dur);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now + n.time);
    osc.stop(now + n.time + n.dur + 0.02);
  });
}

// ==========================================
// 1. ESCENA GRÁFICA (THREE.JS)
// ==========================================
function initGraphics() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060710);
  scene.fog = new THREE.FogExp2(0x060710, 0.014);

  camera = new THREE.PerspectiveCamera(
    48,
    window.innerWidth / window.innerHeight,
    0.1,
    200
  );
  camera.position.set(0, 25.5, 23.5);
  camera.lookAt(0, 1.2, -1);

  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.style.margin = "0";
  document.body.style.overflow = "hidden";
  document.body.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.0, -0.5);
  controls.enableDamping = true;
  controls.update();

  // Iluminación
  const ambientLight = new THREE.AmbientLight(0x454e82, 1.25);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.6);
  dirLight.position.set(10, 28, 14);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 5;
  dirLight.shadow.camera.far = 70;
  const d = 22;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  scene.add(dirLight);

  const pinkLight = new THREE.PointLight(0xff007f, 20, 24);
  pinkLight.position.set(-4.5, 4, -5);
  scene.add(pinkLight);

  const cyanLight = new THREE.PointLight(0x00f0ff, 20, 24);
  cyanLight.position.set(4.5, 4, 4);
  scene.add(cyanLight);

  window.addEventListener("resize", onWindowResize);
}

// ==========================================
// 2. UNIVERSO FÍSICO (AMMO.JS)
// ==========================================
function initPhysics() {
  const collisionConfig = new Ammo.btDefaultCollisionConfiguration();
  const dispatcher = new Ammo.btCollisionDispatcher(collisionConfig);
  const broadphase = new Ammo.btDbvtBroadphase();
  const solver = new Ammo.btSequentialImpulseConstraintSolver();

  physicsWorld = new Ammo.btDiscreteDynamicsWorld(
    dispatcher,
    broadphase,
    solver,
    collisionConfig
  );

  // Gravedad inclinada
  physicsWorld.setGravity(new Ammo.btVector3(0, -18, 7.5));
  transformAux = new Ammo.btTransform();
}

function createBox(w, h, d, pos, rotY, mass, color, emissive = 0x000000, restitution = 0.45) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: emissive ? 0.65 : 0,
    roughness: 0.35,
    metalness: 0.3,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pos);
  mesh.rotation.y = rotY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const shape = new Ammo.btBoxShape(new Ammo.btVector3(w * 0.5, h * 0.5, d * 0.5));
  const transform = new Ammo.btTransform();
  transform.setIdentity();
  transform.setOrigin(new Ammo.btVector3(pos.x, pos.y, pos.z));
  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  transform.setRotation(new Ammo.btQuaternion(quat.x, quat.y, quat.z, quat.w));

  const motionState = new Ammo.btDefaultMotionState(transform);
  const localInertia = new Ammo.btVector3(0, 0, 0);
  if (mass > 0) shape.calculateLocalInertia(mass, localInertia);

  const rbInfo = new Ammo.btRigidBodyConstructionInfo(mass, motionState, shape, localInertia);
  const body = new Ammo.btRigidBody(rbInfo);
  body.setRestitution(restitution);
  body.setFriction(0.1);

  physicsWorld.addRigidBody(body);
  if (mass > 0) rigidBodies.push({ mesh, body });

  return { mesh, body };
}

// ==========================================
// 3. MARCADOR 3D REAL (BACKBOX LED / DMD)
// ==========================================
function createBackboxScoreboard() {
  const halfL = TABLE_L / 2;

  const cabinetGeo = new THREE.BoxGeometry(TABLE_W + 1.2, 7.2, 1.4);
  const cabinetMat = new THREE.MeshStandardMaterial({
    color: 0x12172e,
    roughness: 0.4,
    metalness: 0.5,
  });
  const cabinet = new THREE.Mesh(cabinetGeo, cabinetMat);
  cabinet.position.set(0, 3.6, -halfL - 1.2);
  cabinet.castShadow = true;
  scene.add(cabinet);

  const trimGeo = new THREE.BoxGeometry(TABLE_W + 1.4, 7.4, 0.25);
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xff007f,
    emissive: 0xff007f,
    emissiveIntensity: 0.8,
  });
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.position.set(0, 3.6, -halfL - 0.55);
  scene.add(trim);

  dmdCanvas = document.createElement("canvas");
  dmdCanvas.width = 1024;
  dmdCanvas.height = 512;
  dmdCtx = dmdCanvas.getContext("2d");

  dmdTexture = new THREE.CanvasTexture(dmdCanvas);
  dmdTexture.minFilter = THREE.LinearFilter;

  const screenGeo = new THREE.PlaneGeometry(TABLE_W - 0.2, 6.2);
  const screenMat = new THREE.MeshBasicMaterial({ map: dmdTexture });
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, 3.7, -halfL - 0.39);
  scene.add(screenMesh);

  updateScoreboardTexture();
}

function setDmdBanner(text, duration = 2.0) {
  dmdBannerText = text;
  dmdBannerTimer = duration;
  updateScoreboardTexture();
}

function updateScoreboardTexture() {
  if (!dmdCtx) return;

  const w = dmdCanvas.width;
  const h = dmdCanvas.height;

  dmdCtx.fillStyle = "#080503";
  dmdCtx.fillRect(0, 0, w, h);

  dmdCtx.strokeStyle = "#ff8800";
  dmdCtx.lineWidth = 8;
  dmdCtx.strokeRect(18, 18, w - 36, h - 36);

  dmdCtx.fillStyle = "#ff3377";
  dmdCtx.font = "bold 36px 'Courier New', monospace";
  dmdCtx.textAlign = "center";
  dmdCtx.fillText("★ NEON ARCADE PINBALL ★", w / 2, 72);

  dmdCtx.fillStyle = "#00f0ff";
  dmdCtx.font = "bold 22px 'Courier New', monospace";
  dmdCtx.fillText("Alejandro Hernández Delgado", w / 2, 108);

  dmdCtx.fillStyle = "#ffaa00";
  dmdCtx.shadowColor = "#ff6600";
  dmdCtx.shadowBlur = 18;
  dmdCtx.font = "bold 115px 'Courier New', monospace";
  const formattedScore = String(score).padStart(7, "0");
  dmdCtx.fillText(formattedScore, w / 2, 245);
  dmdCtx.shadowBlur = 0;

  dmdCtx.font = "bold 32px 'Courier New', monospace";
  dmdCtx.textAlign = "left";
  dmdCtx.fillStyle = "#ffd166";
  dmdCtx.fillText(`HI-SCORE: ${String(highScore).padStart(7, "0")}`, 50, 330);

  dmdCtx.textAlign = "right";
  dmdCtx.fillStyle = multiplier > 1 ? "#00ff88" : "#ff8800";
  dmdCtx.fillText(`BONUS x${multiplier}`, w - 50, 330);

  dmdCtx.textAlign = "left";
  dmdCtx.fillStyle = "#ff4466";
  const currentBall = gameOver ? 0 : 4 - ballsLeft;
  dmdCtx.fillText(
    gameOver ? "SIN BOLAS" : `BOLA ${currentBall} DE 3  ${"●".repeat(ballsLeft)}`,
    50,
    385
  );

  dmdCtx.fillStyle = "#1f1205";
  dmdCtx.fillRect(45, 412, w - 90, 58);
  dmdCtx.textAlign = "center";
  dmdCtx.fillStyle = gameOver ? "#ff3355" : "#ffe600";
  dmdCtx.font = "bold 34px 'Courier New', monospace";
  const statusMsg = gameOver
    ? "GAME OVER - PULSA [N] PARA REINICIAR"
    : dmdBannerText;
  dmdCtx.fillText(statusMsg, w / 2, 452);

  dmdCtx.fillStyle = "rgba(0, 0, 0, 0.35)";
  for (let y = 0; y < h; y += 6) {
    dmdCtx.fillRect(0, y, w, 2);
  }

  dmdTexture.needsUpdate = true;
}

// ==========================================
// 4. CONSTRUCCIÓN DE LA MESA COMPLEJA CON ARCO REDONDO
// ==========================================
function buildPinballTable() {
  const halfW = TABLE_W / 2;
  const halfL = TABLE_L / 2;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#10152a";
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "#1c2752";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(0, 240, 255, 0.18)";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(235, 256, 120, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(235, 256, 70, 0, Math.PI * 2); ctx.stroke();

  const boardTex = new THREE.CanvasTexture(canvas);

  const floorGeo = new THREE.BoxGeometry(TABLE_W, 1, TABLE_L);
  const floorMat = new THREE.MeshStandardMaterial({
    map: boardTex,
    roughness: 0.28,
    metalness: 0.25,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(0, -0.5, 0);
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  const floorShape = new Ammo.btBoxShape(new Ammo.btVector3(halfW, 0.5, halfL));
  const floorTr = new Ammo.btTransform();
  floorTr.setIdentity();
  floorTr.setOrigin(new Ammo.btVector3(0, -0.5, 0));
  const floorBody = new Ammo.btRigidBody(
    new Ammo.btRigidBodyConstructionInfo(0, new Ammo.btDefaultMotionState(floorTr), floorShape, new Ammo.btVector3(0, 0, 0))
  );
  floorBody.setRestitution(0.2);
  floorBody.setFriction(0.05);
  physicsWorld.addRigidBody(floorBody);

  // Techo de cristal invisible
  const glassShape = new Ammo.btBoxShape(new Ammo.btVector3(halfW, 0.5, halfL));
  const glassTr = new Ammo.btTransform();
  glassTr.setIdentity();
  glassTr.setOrigin(new Ammo.btVector3(0, WALL_H + 0.5, 0));
  physicsWorld.addRigidBody(
    new Ammo.btRigidBody(
      new Ammo.btRigidBodyConstructionInfo(0, new Ammo.btDefaultMotionState(glassTr), glassShape, new Ammo.btVector3(0, 0, 0))
    )
  );

  // Paredes exteriores y cúpula superior curva
  const wallColor = 0x243b6e;
  const neonTrim = 0x00d9ff;
  const arcCenterZ = -halfL + halfW;
  const straightLen = TABLE_L - halfW;
  const straightCenterZ = (arcCenterZ + halfL) / 2;

  createBox(0.6, WALL_H, straightLen, new THREE.Vector3(-halfW - 0.3, WALL_H / 2, straightCenterZ), 0, 0, wallColor, neonTrim, 0.55);
  createBox(0.6, WALL_H, straightLen, new THREE.Vector3(halfW + 0.3, WALL_H / 2, straightCenterZ), 0, 0, wallColor, neonTrim, 0.55);

  const arcSegments = 24;
  const arcRadius = halfW + 0.25;
  for (let i = 0; i < arcSegments; i++) {
    const a1 = (i / arcSegments) * Math.PI;
    const a2 = ((i + 1) / arcSegments) * Math.PI;
    const midA = (a1 + a2) * 0.5;

    const x = Math.cos(midA) * arcRadius;
    const z = arcCenterZ - Math.sin(midA) * arcRadius;
    const segLen = 2 * arcRadius * Math.sin(Math.PI / (2 * arcSegments)) + 0.18;
    const rotY = midA - Math.PI / 2;

    createBox(
      segLen,
      WALL_H,
      0.55,
      new THREE.Vector3(x, WALL_H / 2, z),
      rotY,
      0,
      0x2b4580,
      0x00f0ff,
      0.75
    );
  }

  // Tope trasero solo en el carril de lanzamiento derecho
  createBox(LANE_WIDTH + 0.6, WALL_H, 0.6, new THREE.Vector3(halfW - LANE_WIDTH / 2, WALL_H / 2, halfL + 0.3), 0, 0, wallColor, neonTrim, 0.2);

  // Pared separadora del carril de lanzamiento
  const laneWallX = halfW - LANE_WIDTH;
  const laneWallLen = TABLE_L - halfW + 0.4;
  const laneWallZ = halfL - laneWallLen / 2;
  createBox(0.35, WALL_H, laneWallLen, new THREE.Vector3(laneWallX, WALL_H / 2, laneWallZ), 0, 0, 0x3b4d80, 0xff007f, 0.5);

  // Compuerta antirretorno en la salida del carril derecho
  createOneWayGate(laneWallX, arcCenterZ - 0.65);

  const playCenterX = -LANE_WIDTH / 2;

  // 1. Tres pasillos superiores (Rollover Lanes)
  createBox(0.24, WALL_H, 2.2, new THREE.Vector3(playCenterX - 1.5, WALL_H / 2, -8.3), 0, 0, 0xff007f, 0xff007f, 0.6);
  createBox(0.24, WALL_H, 2.2, new THREE.Vector3(playCenterX + 1.5, WALL_H / 2, -8.3), 0, 0, 0xff007f, 0xff007f, 0.6);

  // 2. Deflectores laterales medios
  createBox(2.4, WALL_H, 0.35, new THREE.Vector3(-halfW + 1.1, WALL_H / 2, -2.5), -0.65, 0, 0x2c3e75, 0x00ff88, 0.7);
  createBox(2.4, WALL_H, 0.35, new THREE.Vector3(laneWallX - 1.1, WALL_H / 2, -2.5), 0.65, 0, 0x2c3e75, 0x00ff88, 0.7);

  // 3. Dianas de pared
  createWallTarget(-halfW + 0.45, 0.6, 0.35, 1.8, 0xffea00, 350);
  createWallTarget(laneWallX - 0.45, 0.6, 0.35, 1.8, 0xffea00, 350);

  // 4. Embudos inferiores + carriles laterales (Outlanes abiertos sin atascos)
  createBox(2.8, WALL_H, 0.35, new THREE.Vector3(-halfW + 2.73, WALL_H / 2, 8.02), -0.46, 0, 0x2c3e75, 0x00f0ff, 0.45);
  createBox(2.8, WALL_H, 0.35, new THREE.Vector3(laneWallX - 2.73, WALL_H / 2, 8.02), 0.46, 0, 0x2c3e75, 0x00f0ff, 0.45);

  createBox(0.28, WALL_H, 3.2, new THREE.Vector3(-halfW + 1.48, WALL_H / 2, 5.8), 0, 0, 0x3b4d80, 0xff007f, 0.5);
  createBox(0.28, WALL_H, 3.2, new THREE.Vector3(laneWallX - 1.48, WALL_H / 2, 5.8), 0, 0, 0x3b4d80, 0xff007f, 0.5);

  // 5. Slingshots triangulares
  createBox(2.6, WALL_H, 0.35, new THREE.Vector3(playCenterX - 3.5, WALL_H / 2, 5.7), -0.95, 0, 0xff8800, 0xffaa00, 1.45);
  createBox(2.6, WALL_H, 0.35, new THREE.Vector3(playCenterX + 3.5, WALL_H / 2, 5.7), 0.95, 0, 0xff8800, 0xffaa00, 1.45);

  createBumper(playCenterX - 3.3, 4.6, 0.58, 0xffaa00, 150, 17);
  createBumper(playCenterX + 3.3, 4.6, 0.58, 0xffaa00, 150, 17);

  // 6. Clúster principal de 4 Bumpers superiores
  createBumper(playCenterX - 2.2, -5.0, 0.92, 0xff007f, 250, 19);
  createBumper(playCenterX + 2.2, -5.0, 0.92, 0xff007f, 250, 19);
  createBumper(playCenterX, -2.5, 0.95, 0x00f0ff, 300, 20);
  createBumper(playCenterX, -7.2, 0.78, 0xa200ff, 500, 21);

  // 7. Dos bumpers inferiores de recuperación rápida
  createBumper(playCenterX - 2.6, 1.4, 0.65, 0x00ff88, 200, 18);
  createBumper(playCenterX + 2.6, 1.4, 0.65, 0x00ff88, 200, 18);
}

function createOneWayGate(laneWallX, gateZ) {
  const gateWidth = LANE_WIDTH + 0.3;
  const geo = new THREE.BoxGeometry(gateWidth, WALL_H * 0.85, 0.25);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xff0055,
    emissive: 0xff0055,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.3,
  });
  oneWayGateMesh = new THREE.Mesh(geo, mat);
  oneWayGateMesh.position.set(laneWallX + gateWidth * 0.5, WALL_H * 0.45, gateZ);
  scene.add(oneWayGateMesh);

  const shape = new Ammo.btBoxShape(new Ammo.btVector3(gateWidth * 0.5, WALL_H * 0.45, 0.15));
  const tr = new Ammo.btTransform();
  tr.setIdentity();
  tr.setOrigin(new Ammo.btVector3(laneWallX + gateWidth * 0.5, -10, gateZ));
  oneWayGateBody = new Ammo.btRigidBody(
    new Ammo.btRigidBodyConstructionInfo(0, new Ammo.btDefaultMotionState(tr), shape, new Ammo.btVector3(0, 0, 0))
  );
  oneWayGateBody.setRestitution(0.9);
  physicsWorld.addRigidBody(oneWayGateBody);
}

function setOneWayGateState(closed) {
  if (isGateClosed === closed || !oneWayGateBody) return;
  isGateClosed = closed;

  const laneWallX = TABLE_W / 2 - LANE_WIDTH;
  const arcCenterZ = -TABLE_L / 2 + TABLE_W / 2;
  const gateZ = arcCenterZ - 0.65;
  const gateX = laneWallX + (LANE_WIDTH + 0.3) * 0.5;

  oneWayGateMesh.material.opacity = closed ? 0.85 : 0.2;

  const tr = new Ammo.btTransform();
  tr.setIdentity();
  tr.setOrigin(new Ammo.btVector3(gateX, closed ? WALL_H * 0.45 : -10, gateZ));
  oneWayGateBody.setWorldTransform(tr);
  oneWayGateBody.getMotionState().setWorldTransform(tr);
}

// ==========================================
// 5. DIANAS MÓVILES Y SPINNER (TWEEN.JS)
// ==========================================
function createMovingTargets() {
  const playCenterX = -LANE_WIDTH / 2;

  const z1 = -9.9;
  const geo1 = new THREE.BoxGeometry(2.1, 1.0, 0.45);
  const mat1 = new THREE.MeshStandardMaterial({
    color: 0x00ff88,
    emissive: 0x00ff88,
    emissiveIntensity: 0.85,
  });
  movingTarget1Mesh = new THREE.Mesh(geo1, mat1);
  movingTarget1Mesh.position.set(playCenterX - 3.4, 0.5, z1);
  movingTarget1Mesh.castShadow = true;
  scene.add(movingTarget1Mesh);

  movingTarget1Body = createKinematicBox(1.05, 0.5, 0.225, playCenterX - 3.4, 0.5, z1, 1.45);

  new TWEEN.Tween(movingTarget1Pos)
    .to({ x: 3.4 }, 1700)
    .easing(TWEEN.Easing.Sinusoidal.InOut)
    .repeat(Infinity)
    .yoyo(true)
    .onUpdate(() => {
      const wx = playCenterX + movingTarget1Pos.x;
      movingTarget1Mesh.position.x = wx;
      moveKinematicBody(movingTarget1Body, wx, 0.5, z1);
    })
    .start();

  const z2 = 3.1;
  const geo2 = new THREE.BoxGeometry(1.8, 0.9, 0.4);
  const mat2 = new THREE.MeshStandardMaterial({
    color: 0xffea00,
    emissive: 0xffaa00,
    emissiveIntensity: 0.8,
  });
  movingTarget2Mesh = new THREE.Mesh(geo2, mat2);
  movingTarget2Mesh.position.set(playCenterX + 3.0, 0.45, z2);
  movingTarget2Mesh.castShadow = true;
  scene.add(movingTarget2Mesh);

  movingTarget2Body = createKinematicBox(0.9, 0.45, 0.2, playCenterX + 3.0, 0.45, z2, 1.4);

  new TWEEN.Tween(movingTarget2Pos)
    .to({ x: -3.0 }, 1450)
    .easing(TWEEN.Easing.Quadratic.InOut)
    .repeat(Infinity)
    .yoyo(true)
    .onUpdate(() => {
      const wx = playCenterX + movingTarget2Pos.x;
      movingTarget2Mesh.position.x = wx;
      moveKinematicBody(movingTarget2Body, wx, 0.45, z2);
    })
    .start();
}

function createKinematicBox(hx, hy, hz, x, y, z, restitution) {
  const shape = new Ammo.btBoxShape(new Ammo.btVector3(hx, hy, hz));
  const tr = new Ammo.btTransform();
  tr.setIdentity();
  tr.setOrigin(new Ammo.btVector3(x, y, z));

  const body = new Ammo.btRigidBody(
    new Ammo.btRigidBodyConstructionInfo(0, new Ammo.btDefaultMotionState(tr), shape, new Ammo.btVector3(0, 0, 0))
  );
  body.setCollisionFlags(body.getCollisionFlags() | 2);
  body.setActivationState(4);
  body.setRestitution(restitution);
  physicsWorld.addRigidBody(body);
  return body;
}

function moveKinematicBody(body, x, y, z) {
  const ms = body.getMotionState();
  if (ms) {
    const t = new Ammo.btTransform();
    t.setIdentity();
    t.setOrigin(new Ammo.btVector3(x, y, z));
    ms.setWorldTransform(t);
  }
}

function createSpinner() {
  const playCenterX = -LANE_WIDTH / 2;
  const geo = new THREE.BoxGeometry(2.2, 0.7, 0.14);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00f0ff,
    emissiveIntensity: 1.1,
  });
  spinnerMesh = new THREE.Mesh(geo, mat);
  spinnerMesh.position.set(playCenterX, 0.95, -0.3);
  scene.add(spinnerMesh);
}

function triggerSpinner() {
  if (spinnerCooldown > 0) return;
  spinnerCooldown = 0.5;

  const pts = 200 * multiplier;
  score += pts;
  if (score > highScore) highScore = score;
  setDmdBanner(`¡SPINNER +${pts} PTS!`, 1.2);
  updateHUD();

  new TWEEN.Tween({ rot: spinnerMesh.rotation.x })
    .to({ rot: spinnerMesh.rotation.x + Math.PI * 6 }, 750)
    .easing(TWEEN.Easing.Quadratic.Out)
    .onUpdate((obj) => {
      spinnerMesh.rotation.x = obj.rot;
    })
    .start();
}

function createWallTarget(x, z, w, d, color, points) {
  createBox(w, WALL_H * 0.9, d, new THREE.Vector3(x, WALL_H * 0.45, z), 0, 0, color, color, 1.3);
  wallTargets.push({ x, z, points, cooldown: 0 });
}

// ==========================================
// 6. BUMPERS CON FÍSICA + ANIMACIÓN TWEEN.JS
// ==========================================
function createBumper(x, z, radius, color, points, bounceForce) {
  const height = 1.0;

  const shape = new Ammo.btCylinderShape(new Ammo.btVector3(radius, height * 0.5, radius));
  const tr = new Ammo.btTransform();
  tr.setIdentity();
  tr.setOrigin(new Ammo.btVector3(x, height / 2, z));
  const body = new Ammo.btRigidBody(
    new Ammo.btRigidBodyConstructionInfo(0, new Ammo.btDefaultMotionState(tr), shape, new Ammo.btVector3(0, 0, 0))
  );
  body.setRestitution(1.3);
  physicsWorld.addRigidBody(body);

  const coreGeo = new THREE.CylinderGeometry(radius * 0.85, radius * 0.95, height, 24);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x181c30,
    metalness: 0.7,
    roughness: 0.2,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.set(x, height / 2, z);
  coreMesh.castShadow = true;
  scene.add(coreMesh);

  const ringGeo = new THREE.TorusGeometry(radius * 0.92, 0.14, 12, 32);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.9,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.set(x, height + 0.05, z);
  scene.add(ringMesh);

  bumpers.push({
    x,
    z,
    radius,
    points,
    bounceForce,
    ringMesh,
    ringMat,
    cooldown: 0,
  });
}

function triggerBumperHit(bumper, dirX, dirZ) {
  if (bumper.cooldown > 0) return;
  bumper.cooldown = 0.12;

  const len = Math.hypot(dirX, dirZ) || 1;
  const jitter = (Math.random() - 0.5) * 0.28;
  const nx = dirX / len + jitter;
  const nz = dirZ / len;
  const nLen = Math.hypot(nx, nz) || 1;

  ballBody.setLinearVelocity(
    new Ammo.btVector3((nx / nLen) * bumper.bounceForce, 0, (nz / nLen) * bumper.bounceForce)
  );

  comboTimer = 3.5;
  multiplier = Math.min(5, multiplier + 1);
  const earned = bumper.points * multiplier;
  score += earned;
  if (score > highScore) highScore = score;

  setDmdBanner(`+${earned} PTS! (COMBO x${multiplier})`, 1.5);
  updateHUD();

  bumper.ringMesh.scale.set(1.5, 1.5, 1.5);
  bumper.ringMat.emissiveIntensity = 3.8;

  new TWEEN.Tween({ s: 1.5, glow: 3.8 })
    .to({ s: 1.0, glow: 0.9 }, 400)
    .easing(TWEEN.Easing.Elastic.Out)
    .onUpdate((obj) => {
      bumper.ringMesh.scale.set(obj.s, obj.s, obj.s);
      bumper.ringMat.emissiveIntensity = obj.glow;
    })
    .start();
}

// ==========================================
// 7. ESTRUCTURAS ARTICULADAS: FLIPPERS
// ==========================================
function createFlippers() {
  const playCenterX = -LANE_WIDTH / 2;
  const flipperZ = 10.0;
  const flipperLen = 2.15;

  leftFlipperHinge = buildSingleFlipper(
    new THREE.Vector3(playCenterX - 3.1, 0.5, flipperZ),
    flipperLen,
    true
  );

  rightFlipperHinge = buildSingleFlipper(
    new THREE.Vector3(playCenterX + 3.1, 0.5, flipperZ),
    flipperLen,
    false
  );
}

function buildSingleFlipper(pivotPos, length, isLeft) {
  const thickness = 0.42;
  const height = 0.85;
  const dir = isLeft ? 1 : -1;

  const anchorShape = new Ammo.btSphereShape(0.1);
  const anchorTr = new Ammo.btTransform();
  anchorTr.setIdentity();
  anchorTr.setOrigin(new Ammo.btVector3(pivotPos.x, pivotPos.y, pivotPos.z));
  const anchorBody = new Ammo.btRigidBody(
    new Ammo.btRigidBodyConstructionInfo(0, new Ammo.btDefaultMotionState(anchorTr), anchorShape, new Ammo.btVector3(0, 0, 0))
  );
  physicsWorld.addRigidBody(anchorBody);

  const startPos = new THREE.Vector3(
    pivotPos.x + dir * (length * 0.5),
    pivotPos.y,
    pivotPos.z
  );
  const { body: flipperBody } = createBox(
    length,
    height,
    thickness,
    startPos,
    0,
    4.2,
    0x00f0ff,
    0x0088ff,
    0.45
  );
  flipperBody.setActivationState(4);

  const hinge = new Ammo.btHingeConstraint(
    anchorBody,
    flipperBody,
    new Ammo.btVector3(0, 0, 0),
    new Ammo.btVector3(-dir * (length * 0.5), 0, 0),
    new Ammo.btVector3(0, 1, 0),
    new Ammo.btVector3(0, 1, 0),
    true
  );

  if (isLeft) {
    hinge.setLimit(-0.48, 0.55, 0.9, 0.3, 1.0);
  } else {
    hinge.setLimit(-0.55, 0.48, 0.9, 0.3, 1.0);
  }

  physicsWorld.addConstraint(hinge, true);
  return hinge;
}

// ==========================================
// 8. LANZADOR (PLUNGER) Y BOLA
// ==========================================
function createPlunger() {
  const halfW = TABLE_W / 2;
  const halfL = TABLE_L / 2;
  const laneCenterX = halfW - LANE_WIDTH / 2;

  const geo = new THREE.CylinderGeometry(0.45, 0.45, 1.6, 16);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xff0055,
    emissive: 0xff0055,
    emissiveIntensity: 0.7,
  });
  plungerMesh = new THREE.Mesh(geo, mat);
  plungerMesh.position.set(laneCenterX, 0.5, halfL - 1.1);
  scene.add(plungerMesh);
}

function spawnBall() {
  ballLostCooldown = false;
  setOneWayGateState(false);

  if (ballMesh) {
    scene.remove(ballMesh);
    physicsWorld.removeRigidBody(ballBody);
    const idx = rigidBodies.findIndex((item) => item.mesh === ballMesh);
    if (idx !== -1) rigidBodies.splice(idx, 1);
  }

  const halfW = TABLE_W / 2;
  const halfL = TABLE_L / 2;
  const startX = halfW - LANE_WIDTH / 2;
  const startZ = halfL - 2.6;

  const geo = new THREE.SphereGeometry(BALL_RADIUS, 32, 32);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xe8f1ff,
    metalness: 0.92,
    roughness: 0.1,
  });
  ballMesh = new THREE.Mesh(geo, mat);
  ballMesh.position.set(startX, BALL_RADIUS, startZ);
  ballMesh.castShadow = true;
  scene.add(ballMesh);

  const shape = new Ammo.btSphereShape(BALL_RADIUS);
  const tr = new Ammo.btTransform();
  tr.setIdentity();
  tr.setOrigin(new Ammo.btVector3(startX, BALL_RADIUS, startZ));

  const mass = 1.0;
  const inertia = new Ammo.btVector3(0, 0, 0);
  shape.calculateLocalInertia(mass, inertia);

  const rbInfo = new Ammo.btRigidBodyConstructionInfo(
    mass,
    new Ammo.btDefaultMotionState(tr),
    shape,
    inertia
  );
  ballBody = new Ammo.btRigidBody(rbInfo);
  ballBody.setRestitution(0.5);
  ballBody.setFriction(0.03);
  ballBody.setDamping(0.02, 0.03);
  ballBody.setActivationState(4);

  ballBody.setCcdMotionThreshold(0.05);
  ballBody.setCcdSweptSphereRadius(BALL_RADIUS * 0.8);

  physicsWorld.addRigidBody(ballBody);
  rigidBodies.push({ mesh: ballMesh, body: ballBody });
}

function launchBall() {
  if (gameOver || !ballMesh) return;
  const halfW = TABLE_W / 2;
  const laneWallX = halfW - LANE_WIDTH;
  if (ballMesh.position.x > laneWallX && ballMesh.position.z > 2) {
    const power = 32 + plungerCharge * 22;
    ballBody.setLinearVelocity(new Ammo.btVector3(0, 0, -power));
    setDmdBanner("¡BOLA EN JUEGO!", 1.8);
  }
  plungerCharge = 0;
}

// ==========================================
// 9. CONTROLES, HUD Y GRABACIÓN (TECLA R)
// ==========================================
function setupInputs() {
  window.addEventListener("keydown", (e) => {
    ensureAudioContext();

    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = true;
    if (e.code === "Space") {
      e.preventDefault();
      if (!keys.space && !gameOver) {
        keys.space = true;
        isChargingPlunger = true;
      }
    }
    if (e.code === "KeyN" || (e.code === "Enter" && gameOver)) {
      resetGame();
    }
    if (e.code === "KeyR") {
      toggleRecording();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
    if (e.code === "Space") {
      keys.space = false;
      isChargingPlunger = false;
      launchBall();
    }
  });
}

function toggleRecording() {
  if (!isRecording) {
    const stream = renderer.domElement.captureStream(60);
    mediaRecorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    recordedChunks = [];
    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "pinball_alejandro.webm";
      a.click();
    };
    mediaRecorder.start();
    isRecording = true;
    updateHUD();
  } else {
    mediaRecorder.stop();
    isRecording = false;
    updateHUD();
  }
}

function createUI() {
  const hud = document.createElement("div");
  hud.id = "pinball-hud";
  hud.style.cssText = `
    position: fixed; top: 14px; left: 14px;
    color: #fff; font-family: 'Segoe UI', monospace;
    background: rgba(10, 14, 30, 0.8);
    border: 1px solid #00f0ff; border-radius: 10px;
    padding: 12px 16px; pointer-events: none;
    box-shadow: 0 0 15px rgba(0, 240, 255, 0.3);
  `;
  document.body.appendChild(hud);
  updateHUD();
}

function updateHUD() {
  const hud = document.getElementById("pinball-hud");
  if (!hud) return;
  const recBadge = isRecording
    ? `<div style="color:#ff3366;font-weight:bold;margin-top:6px;">● GRABANDO VÍDEO ([R] para guardar)</div>`
    : `<div style="color:#8899cc;font-size:12px;margin-top:6px;">[R] Grabar vídeo | [N] Reiniciar partida</div>`;

  hud.innerHTML = `
    <div style="font-size:18px;font-weight:bold;color:#00f0ff;">NEON PINBALL 3D</div>
    <div style="font-size:11px;color:#94a3b8;margin-bottom:6px;">Alejandro Hernández Delgado</div>
    <div style="font-size:15px;">PUNTOS: <span style="color:#ffea00;font-weight:bold;">${score}</span> <span style="color:#00ff88;font-size:13px;">(x${multiplier})</span></div>
    <div style="font-size:14px;">BOLAS: <span style="color:#ff007f;font-weight:bold;">${"● ".repeat(Math.max(0, ballsLeft))}</span></div>
    <div style="font-size:12px;color:#cbd5e1;margin-top:8px;">
      <b>[Espacio]</b> Mantener y soltar para lanzar<br>
      <b>[A / ←]</b> Paleta Izq &nbsp;|&nbsp; <b>[D / →]</b> Paleta Der
    </div>
    ${gameOver ? `<div style="color:#ffea00;font-weight:bold;margin-top:8px;">GAME OVER — Pulsa [N] o [ENTER]</div>` : ""}
    ${recBadge}
  `;
}

function resetGame() {
  score = 0;
  ballsLeft = 3;
  multiplier = 1;
  comboTimer = 0;
  gameOver = false;
  setDmdBanner("NUEVA PARTIDA - ¡SUERTE!", 2.2);
  updateHUD();
  spawnBall();
}

// ==========================================
// 10. BUCLE DE SIMULACIÓN Y RENDERIZADO
// ==========================================
function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);

  if (!gameOver) {
    updateControlsPhysics(dt);
    physicsWorld.stepSimulation(dt, 10);
    syncPhysicsToGraphics();
    checkInteractionsAndDrain(dt);
  }

  if (comboTimer > 0) {
    comboTimer -= dt;
    if (comboTimer <= 0) {
      multiplier = 1;
      updateHUD();
      updateScoreboardTexture();
    }
  }
  if (dmdBannerTimer > 0) {
    dmdBannerTimer -= dt;
    if (dmdBannerTimer <= 0 && !gameOver) {
      dmdBannerText = "MANTÉN [ESPACIO] O GOLPEA";
      updateScoreboardTexture();
    }
  }

  TWEEN.update();
  controls.update();
  renderer.render(scene, camera);
}

function updateControlsPhysics(dt) {
  const swingSpeed = 26;
  const returnSpeed = 16;
  const maxTorque = 70;

  // Paleta izquierda: positivo sube (-Z), negativo baja (+Z)
  leftFlipperHinge.enableAngularMotor(
    true,
    keys.left ? swingSpeed : -returnSpeed,
    maxTorque
  );

  // Paleta derecha: negativo sube (-Z), positivo baja (+Z)
  rightFlipperHinge.enableAngularMotor(
    true,
    keys.right ? -swingSpeed : returnSpeed,
    maxTorque
  );

  const halfL = TABLE_L / 2;
  if (isChargingPlunger) {
    plungerCharge = Math.min(1, plungerCharge + dt * 1.4);
  }
  plungerMesh.position.z = halfL - 1.1 + plungerCharge * 0.85;
}

function syncPhysicsToGraphics() {
  for (let i = 0; i < rigidBodies.length; i++) {
    const obj = rigidBodies[i];
    const ms = obj.body.getMotionState();
    if (ms) {
      ms.getWorldTransform(transformAux);
      const p = transformAux.getOrigin();
      const q = transformAux.getRotation();
      obj.mesh.position.set(p.x(), p.y(), p.z());
      obj.mesh.quaternion.set(q.x(), q.y(), q.z(), q.w());
    }
  }
}

function checkInteractionsAndDrain(dt) {
  if (!ballMesh || ballLostCooldown) return;

  const bx = ballMesh.position.x;
  const bz = ballMesh.position.z;
  const laneWallX = TABLE_W / 2 - LANE_WIDTH;

  // Cerrar la compuerta antirretorno en cuanto la bola entra en el tablero principal
  if (!isGateClosed && bx < laneWallX - 0.5) {
    setOneWayGateState(true);
  }

  // Rebotes en bumpers
  for (const b of bumpers) {
    if (b.cooldown > 0) b.cooldown -= dt;
    const dx = bx - b.x;
    const dz = bz - b.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= b.radius + BALL_RADIUS + 0.08) {
      triggerBumperHit(b, dx, dz);
    }
  }

  // Dianas de pared laterales
  for (const wt of wallTargets) {
    if (wt.cooldown > 0) wt.cooldown -= dt;
    if (wt.cooldown <= 0 && Math.abs(bx - wt.x) < 0.7 && Math.abs(bz - wt.z) < 1.1) {
      wt.cooldown = 0.5;
      const pts = wt.points * multiplier;
      score += pts;
      if (score > highScore) highScore = score;
      setDmdBanner(`¡DIANA LATERAL +${pts}!`, 1.4);
      updateHUD();
    }
  }

  // Spinner central
  if (spinnerCooldown > 0) spinnerCooldown -= dt;
  if (spinnerMesh && Math.abs(bx - spinnerMesh.position.x) < 1.2 && Math.abs(bz - spinnerMesh.position.z) < 0.45) {
    triggerSpinner();
  }

  // Dianas móviles
  if (movingTarget1Mesh && Math.abs(bx - movingTarget1Mesh.position.x) < 1.25 && Math.abs(bz - movingTarget1Mesh.position.z) < 0.7) {
    score += 400 * multiplier;
    if (score > highScore) highScore = score;
    setDmdBanner(`¡DIANA SUPERIOR +${400 * multiplier}!`, 1.3);
    updateHUD();
  }
  if (movingTarget2Mesh && Math.abs(bx - movingTarget2Mesh.position.x) < 1.1 && Math.abs(bz - movingTarget2Mesh.position.z) < 0.65) {
    score += 300 * multiplier;
    if (score > highScore) highScore = score;
    setDmdBanner(`¡DIANA INFERIOR +${300 * multiplier}!`, 1.3);
    updateHUD();
  }

  // Desagüe real: si la bola cae por debajo de las paletas
  if (bz > TABLE_L / 2 + 0.4 && bx < laneWallX) {
    ballLostCooldown = true;
    ballsLeft--;
    multiplier = 1;
    comboTimer = 0;

    if (ballsLeft > 0) {
      playLoseLifeSound();
      setDmdBanner(`¡BOLA PERDIDA! QUEDAN ${ballsLeft}`, 2.5);
      updateHUD();
      setTimeout(() => {
        if (!gameOver) spawnBall();
      }, 900);
    } else {
      playGameOverSound();
      gameOver = true;
      updateHUD();
      updateScoreboardTexture();
    }
  }
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}