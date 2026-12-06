import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const EMOTION_PROFILES = {
  calm: {
    label: 'Calm',
    dotColor: '#7fb28e',
    keyColor: 0xffe4c4,
    rimColor: 0x9ec5e8,
    headTilt: 0.0,
    headNod: 0.0,
    smile: 0.18,
    browUp: 0.0,
    browTilt: 0.0,
    blush: 0.12,
    eyeSquint: 0.0,
    mouthO: 0.0,
  },
  happy: {
    label: 'Happy',
    dotColor: '#e4ba88',
    keyColor: 0xffe2b3,
    rimColor: 0xf7b28b,
    headTilt: 0.06,
    headNod: -0.04,
    smile: 0.85,
    browUp: 0.25,
    browTilt: 0.05,
    blush: 0.32,
    eyeSquint: 0.35,
    mouthO: 0.08,
  },
  playful: {
    label: 'Playful',
    dotColor: '#eb9d68',
    keyColor: 0xffd9a8,
    rimColor: 0xf0937e,
    headTilt: -0.11,
    headNod: -0.02,
    smile: 0.72,
    browUp: 0.38,
    browTilt: 0.16,
    blush: 0.35,
    eyeSquint: 0.22,
    mouthO: 0.12,
  },
  loving: {
    label: 'Loving',
    dotColor: '#dc7a6b',
    keyColor: 0xffd5c2,
    rimColor: 0xe68888,
    headTilt: 0.09,
    headNod: 0.04,
    smile: 0.65,
    browUp: 0.12,
    browTilt: -0.08,
    blush: 0.72,
    eyeSquint: 0.28,
    mouthO: 0.0,
  },
  shy: {
    label: 'Shy',
    dotColor: '#e08d99',
    keyColor: 0xffd8cf,
    rimColor: 0xd99aa5,
    headTilt: -0.09,
    headNod: 0.12,
    smile: 0.35,
    browUp: 0.15,
    browTilt: -0.14,
    blush: 0.92,
    eyeSquint: 0.15,
    mouthO: 0.0,
  },
  curious: {
    label: 'Curious',
    dotColor: '#7ea8c9',
    keyColor: 0xfff0d9,
    rimColor: 0x7cb8e0,
    headTilt: 0.13,
    headNod: -0.05,
    smile: 0.15,
    browUp: 0.55,
    browTilt: 0.14,
    blush: 0.1,
    eyeSquint: 0.0,
    mouthO: 0.18,
  },
  excited: {
    label: 'Excited',
    dotColor: '#f2b866',
    keyColor: 0xffe4a8,
    rimColor: 0xf59f6c,
    headTilt: 0.05,
    headNod: -0.08,
    smile: 0.95,
    browUp: 0.6,
    browTilt: 0.06,
    blush: 0.45,
    eyeSquint: 0.2,
    mouthO: 0.32,
  },
  sad: {
    label: 'Sad',
    dotColor: '#8d9cb0',
    keyColor: 0xd8e0eb,
    rimColor: 0x6f87a8,
    headTilt: -0.06,
    headNod: 0.14,
    smile: -0.45,
    browUp: 0.28,
    browTilt: -0.28,
    blush: 0.05,
    eyeSquint: 0.12,
    mouthO: 0.0,
  },
  concerned: {
    label: 'Concerned',
    dotColor: '#c9a679',
    keyColor: 0xf0dec8,
    rimColor: 0x8da6c2,
    headTilt: 0.07,
    headNod: 0.06,
    smile: -0.18,
    browUp: 0.34,
    browTilt: -0.22,
    blush: 0.08,
    eyeSquint: 0.08,
    mouthO: 0.04,
  },
};

export class Avatar3DEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.clock = new THREE.Clock();
    this.loader = new GLTFLoader();

    this.mode = 'builtin'; // 'builtin' | 'rpm'
    this.emotion = 'calm';
    this.targetProfile = { ...EMOTION_PROFILES.calm };
    this.currentProfile = { ...EMOTION_PROFILES.calm };

    this.isSpeaking = false;
    this.speechEnergy = 0;
    this.targetSpeechEnergy = 0;
    this.visemeIndex = 0;

    this.pointer = { x: 0, y: 0 };
    this.blinkTimer = 2.4;
    this.blinkValue = 0;

    this.rpmRoot = null;
    this.rpmMorphMeshes = [];
    this.rpmBones = {};

    this.builtinGroup = null;
    this.builtinParts = {};

    this._initScene();
    this._buildBuiltinAvatar();
    this._bindEvents();
    this._animate();
  }

  _initScene() {
    this.scene = new THREE.Scene();

    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 40);
    this.camera.position.set(0, 1.56, 1.48);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, 1.48, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.85;
    this.controls.maxDistance = 2.5;
    this.controls.minPolarAngle = Math.PI * 0.34;
    this.controls.maxPolarAngle = Math.PI * 0.58;
    this.controls.minAzimuthAngle = -Math.PI * 0.28;
    this.controls.maxAzimuthAngle = Math.PI * 0.28;
    this.controls.update();

    // Cinematic 3-Point Portrait Lighting
    this.ambientLight = new THREE.HemisphereLight(0xfff1e0, 0x241d19, 0.9);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffe4c4, 2.2);
    this.keyLight.position.set(1.6, 2.4, 2.2);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xf5d6c6, 0.85);
    this.fillLight.position.set(-1.9, 1.5, 1.4);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0x9ec5e8, 1.55);
    this.rimLight.position.set(-0.8, 2.2, -2.0);
    this.scene.add(this.rimLight);

    // Subtle warm halo behind portrait
    const haloGeo = new THREE.CircleGeometry(1.15, 48);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xe4ba88,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
    });
    this.halo = new THREE.Mesh(haloGeo, haloMat);
    this.halo.position.set(0, 1.48, -0.75);
    this.scene.add(this.halo);
  }

  _buildBuiltinAvatar() {
    const root = new THREE.Group();
    root.position.set(0, 0, 0);

    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1c7ab,
      roughness: 0.44,
      metalness: 0.0,
      clearcoat: 0.08,
      clearcoatRoughness: 0.65,
      sheen: 0.28,
      sheenColor: new THREE.Color(0xffd6c2),
    });

    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x221713,
      roughness: 0.42,
      metalness: 0.12,
    });

    const lipMat = new THREE.MeshPhysicalMaterial({
      color: 0xc96b63,
      roughness: 0.3,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
    });

    const blushMat = new THREE.MeshBasicMaterial({
      color: 0xe57373,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });

    const dressMat = new THREE.MeshStandardMaterial({
      color: 0x2d2420,
      roughness: 0.72,
      metalness: 0.05,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe5be85,
      roughness: 0.22,
      metalness: 0.88,
    });

    // Upper Body / Torso (breathing pivot)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 1.02, 0);
    root.add(torsoGroup);

    // Shoulders & bust
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.22, 16, 28), dressMat);
    chest.scale.set(1.38, 1.0, 0.76);
    chest.position.set(0, 0.04, -0.02);
    torsoGroup.add(chest);

    const collarbone = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 20), skinMat);
    collarbone.scale.set(1.35, 0.48, 0.78);
    collarbone.position.set(0, 0.23, -0.005);
    torsoGroup.add(collarbone);

    // Subtle gold necklace
    const necklace = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.0045, 10, 32), goldMat);
    necklace.rotation.x = Math.PI * 0.46;
    necklace.position.set(0, 0.255, 0.025);
    torsoGroup.add(necklace);

    const pendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), goldMat);
    pendant.position.set(0, 0.22, 0.105);
    torsoGroup.add(pendant);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.16, 24), skinMat);
    neck.position.set(0, 0.34, -0.005);
    torsoGroup.add(neck);

    // Head Pivot
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.48, 0.01);
    torsoGroup.add(headGroup);

    // Sculpted Head (soft oval jawline)
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.142, 36, 32), skinMat);
    cranium.scale.set(0.92, 1.08, 0.96);
    cranium.position.set(0, 0.02, 0);
    headGroup.add(cranium);

    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.072, 24, 20), skinMat);
    chin.scale.set(0.95, 0.92, 0.88);
    chin.position.set(0, -0.075, 0.045);
    headGroup.add(chin);

    // Ears & Gold Earrings
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 16), skinMat);
      ear.scale.set(0.55, 1.25, 0.72);
      ear.position.set(side * 0.132, 0.0, -0.01);
      headGroup.add(ear);

      const earring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0024, 8, 20), goldMat);
      earring.position.set(side * 0.135, -0.032, -0.005);
      earring.rotation.y = Math.PI * 0.5;
      headGroup.add(earring);
    });

    // Nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.044, 16), skinMat);
    nose.rotation.x = Math.PI * 0.16;
    nose.position.set(0, -0.005, 0.135);
    headGroup.add(nose);

    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.013, 16, 16), skinMat);
    noseTip.position.set(0, -0.022, 0.141);
    headGroup.add(noseTip);

    // Eyes (Left & Right)
    const eyes = [];
    const eyelids = [];
    const brows = [];
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f2, roughness: 0.15 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.12, metalness: 0.08 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0d0907 });
    const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lashMat = new THREE.MeshStandardMaterial({ color: 0x160f0d, roughness: 0.6 });

    [-1, 1].forEach((side) => {
      const eyeSocket = new THREE.Group();
      eyeSocket.position.set(side * 0.047, 0.024, 0.114);
      headGroup.add(eyeSocket);

      const eyeball = new THREE.Group();
      eyeSocket.add(eyeball);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.021, 20, 20), scleraMat);
      sclera.scale.set(1.05, 0.92, 0.85);
      eyeball.add(sclera);

      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0115, 24), irisMat);
      iris.position.set(0, 0, 0.0182);
      eyeball.add(iris);

      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0058, 20), pupilMat);
      pupil.position.set(0, 0, 0.0188);
      eyeball.add(pupil);

      const catchlight = new THREE.Mesh(new THREE.CircleGeometry(0.0026, 12), catchlightMat);
      catchlight.position.set(0.0038, 0.0042, 0.0193);
      eyeball.add(catchlight);

      // Eyelash arch
      const lash = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0025, 8, 18, Math.PI * 0.82), lashMat);
      lash.rotation.z = Math.PI * 0.09;
      lash.position.set(0, 0.003, 0.005);
      eyeSocket.add(lash);

      // Upper Eyelid for blinking
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.0226, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
        skinMat
      );
      lid.scale.set(1.06, 0.96, 0.9);
      lid.rotation.x = -Math.PI * 0.42; // open
      eyeSocket.add(lid);

      eyes.push(eyeball);
      eyelids.push(lid);

      // Eyebrow
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.032, 6, 12), hairMat);
      brow.rotation.z = Math.PI * 0.5 - side * 0.1;
      brow.position.set(side * 0.048, 0.056, 0.122);
      headGroup.add(brow);
      brows.push({ mesh: brow, side, baseY: 0.056, baseRotZ: Math.PI * 0.5 - side * 0.1 });
    });

    // Blush Cheeks
    const blushes = [];
    [-1, 1].forEach((side) => {
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.026, 20), blushMat.clone());
      blush.position.set(side * 0.068, -0.016, 0.116);
      blush.rotation.y = side * 0.44;
      headGroup.add(blush);
      blushes.push(blush);
    });

    // Expressive Mouth & Lips
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.064, 0.123);
    headGroup.add(mouthGroup);

    const innerMouth = new THREE.Mesh(
      new THREE.SphereGeometry(0.019, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x451a1b })
    );
    innerMouth.scale.set(1.15, 0.15, 0.4);
    innerMouth.position.set(0, 0, -0.004);
    mouthGroup.add(innerMouth);

    const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.032, 8, 16), lipMat);
    upperLip.rotation.z = Math.PI * 0.5;
    upperLip.position.set(0, 0.005, 0.003);
    mouthGroup.add(upperLip);

    const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0072, 0.028, 8, 16), lipMat);
    lowerLip.rotation.z = Math.PI * 0.5;
    lowerLip.position.set(0, -0.006, 0.002);
    mouthGroup.add(lowerLip);

    // Layered Hair
    const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.152, 32, 28), hairMat);
    hairCrown.scale.set(0.98, 1.08, 1.02);
    hairCrown.position.set(0, 0.042, -0.018);
    headGroup.add(hairCrown);

    // Flowing back hair
    const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.32, 14, 24), hairMat);
    backHair.scale.set(1.06, 1.0, 0.72);
    backHair.position.set(0, -0.14, -0.095);
    headGroup.add(backHair);

    // Side framing strands
    [-1, 1].forEach((side) => {
      const sideStrand = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.28, 10, 16), hairMat);
      sideStrand.position.set(side * 0.118, -0.08, 0.015);
      sideStrand.rotation.z = side * 0.08;
      headGroup.add(sideStrand);

      // Soft swept bangs
      const bang = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 16), hairMat);
      bang.scale.set(1.15, 0.62, 0.75);
      bang.position.set(side * 0.056, 0.115, 0.088);
      bang.rotation.z = -side * 0.34;
      headGroup.add(bang);
    });

    this.builtinGroup = root;
    this.builtinParts = {
      torsoGroup,
      headGroup,
      eyes,
      eyelids,
      brows,
      blushes,
      mouthGroup,
      innerMouth,
      upperLip,
      lowerLip,
    };

    this.scene.add(root);
  }

  /**
   * Load a Ready Player Me .glb URL or local object URL
   */
  async loadGLBAvatar(url, onProgress) {
    let finalUrl = url.trim();
    if (finalUrl.includes('models.readyplayer.me') && !finalUrl.includes('morphTargets')) {
      const sep = finalUrl.includes('?') ? '&' : '?';
      finalUrl = `${finalUrl}${sep}morphTargets=ARKit,Oculus%20Visemes&textureAtlas=1024`;
    }

    return new Promise((resolve, reject) => {
      this.loader.load(
        finalUrl,
        (gltf) => {
          this._clearRPMAvatar();

          const model = gltf.scene;
          this.rpmRoot = model;
          this.rpmMorphMeshes = [];
          this.rpmBones = {};

          model.traverse((node) => {
            if (node.isMesh) {
              node.frustumCulled = false;
              if (node.morphTargetDictionary && node.morphTargetInfluences) {
                this.rpmMorphMeshes.push(node);
              }
            }
            if (node.isBone) {
              const name = node.name.toLowerCase();
              if (name === 'head' || name.includes('mixamorighead')) this.rpmBones.head = node;
              if (name === 'neck' || name.includes('mixamorigneck')) this.rpmBones.neck = node;
              if (name === 'spine2' || name === 'spine1' || name === 'spine') {
                if (!this.rpmBones.spine) this.rpmBones.spine = node;
              }
              if (name === 'leftarm' || name.includes('leftarm')) this.rpmBones.leftArm = node;
              if (name === 'rightarm' || name.includes('rightarm')) this.rpmBones.rightArm = node;
            }
          });

          // Relax T-pose arms if present
          if (this.rpmBones.leftArm) this.rpmBones.leftArm.rotation.z = 1.18;
          if (this.rpmBones.rightArm) this.rpmBones.rightArm.rotation.z = -1.18;

          // Auto-frame portrait camera to model height
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());

          model.position.x -= center.x;
          model.position.z -= center.z;
          model.position.y -= box.min.y;

          const headY = size.y > 0.5 ? size.y * 0.87 : 1.5;
          this.controls.target.set(0, headY, 0);
          this.camera.position.set(0, headY + 0.05, Math.max(0.9, size.y * 0.65));
          this.controls.update();

          if (this.builtinGroup) this.builtinGroup.visible = false;
          this.scene.add(model);
          this.mode = 'rpm';

          resolve({
            morphCount: this.rpmMorphMeshes.length,
            hasHeadBone: Boolean(this.rpmBones.head),
          });
        },
        (evt) => {
          if (onProgress && evt.total) {
            onProgress(Math.round((evt.loaded / evt.total) * 100));
          }
        },
        (err) => {
          reject(err);
        }
      );
    });
  }

  resetToBuiltin() {
    this._clearRPMAvatar();
    if (this.builtinGroup) this.builtinGroup.visible = true;
    this.mode = 'builtin';
    this.controls.target.set(0, 1.48, 0);
    this.camera.position.set(0, 1.56, 1.48);
    this.controls.update();
  }

  _clearRPMAvatar() {
    if (this.rpmRoot) {
      this.scene.remove(this.rpmRoot);
      this.rpmRoot.traverse((node) => {
        if (node.isMesh) {
          node.geometry?.dispose();
          if (Array.isArray(node.material)) {
            node.material.forEach((m) => m.dispose());
          } else {
            node.material?.dispose();
          }
        }
      });
      this.rpmRoot = null;
      this.rpmMorphMeshes = [];
      this.rpmBones = {};
    }
  }

  setEmotion(emotionKey) {
    const key = EMOTION_PROFILES[emotionKey] ? emotionKey : 'calm';
    this.emotion = key;
    this.targetProfile = { ...EMOTION_PROFILES[key] };
  }

  setSpeaking(speaking) {
    this.isSpeaking = speaking;
    if (!speaking) {
      this.targetSpeechEnergy = 0;
    }
  }

  pulseSpeech(energy, visemeIndex = 0) {
    this.targetSpeechEnergy = Math.max(0, Math.min(1, energy));
    this.visemeIndex = visemeIndex;
  }

  _setMorph(name, value, lerpSpeed = 0.2) {
    for (const mesh of this.rpmMorphMeshes) {
      const idx = mesh.morphTargetDictionary[name];
      if (idx !== undefined) {
        mesh.morphTargetInfluences[idx] = THREE.MathUtils.lerp(
          mesh.morphTargetInfluences[idx],
          THREE.MathUtils.clamp(value, 0, 1),
          lerpSpeed
        );
      }
    }
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    });

    window.addEventListener('pointermove', (e) => {
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    });
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // Smoothly interpolate emotion parameters
    const lerpAmt = 1 - Math.exp(-5.5 * dt);
    for (const k of ['headTilt', 'headNod', 'smile', 'browUp', 'browTilt', 'blush', 'eyeSquint', 'mouthO']) {
      this.currentProfile[k] = THREE.MathUtils.lerp(this.currentProfile[k], this.targetProfile[k], lerpAmt);
    }

    // Smooth studio lighting transition by emotion
    this.keyLight.color.lerp(new THREE.Color(this.targetProfile.keyColor), lerpAmt * 0.5);
    this.rimLight.color.lerp(new THREE.Color(this.targetProfile.rimColor), lerpAmt * 0.5);
    this.halo.material.color.lerp(new THREE.Color(this.targetProfile.keyColor), lerpAmt * 0.4);

    // Natural eye blink timer
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkValue = 1;
      this.blinkTimer = 2.6 + Math.random() * 3.4;
    } else {
      this.blinkValue = Math.max(0, this.blinkValue - dt * 9.5);
    }

    // Smooth speech energy for lip-sync
    if (this.isSpeaking) {
      const wave = 0.25 + 0.55 * Math.abs(Math.sin(t * 14.5) * Math.cos(t * 6.3));
      const target = Math.max(this.targetSpeechEnergy, wave);
      this.speechEnergy = THREE.MathUtils.lerp(this.speechEnergy, target, 1 - Math.exp(-20 * dt));
      this.targetSpeechEnergy = THREE.MathUtils.lerp(this.targetSpeechEnergy, 0.2, dt * 6);
    } else {
      this.speechEnergy = THREE.MathUtils.lerp(this.speechEnergy, 0, 1 - Math.exp(-14 * dt));
    }

    if (this.mode === 'builtin') {
      this._updateBuiltinAvatar(t);
    } else {
      this._updateRPMAvatar(t);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  _updateBuiltinAvatar(t) {
    const p = this.builtinParts;
    const c = this.currentProfile;

    // Gentle breathing
    const breath = Math.sin(t * 1.85) * 0.006;
    p.torsoGroup.position.y = 1.02 + breath;
    p.torsoGroup.rotation.y = Math.sin(t * 0.55) * 0.025;

    // Head tracking + emotion posture + speech nod
    const speechNod = this.isSpeaking ? Math.sin(t * 5.2) * 0.028 * this.speechEnergy : 0;
    const targetHeadY = this.pointer.x * 0.22 + Math.sin(t * 0.7) * 0.025;
    const targetHeadX = -this.pointer.y * 0.12 + c.headNod + speechNod;
    const targetHeadZ = c.headTilt + Math.sin(t * 0.9) * 0.015;

    p.headGroup.rotation.y = THREE.MathUtils.lerp(p.headGroup.rotation.y, targetHeadY, 0.08);
    p.headGroup.rotation.x = THREE.MathUtils.lerp(p.headGroup.rotation.x, targetHeadX, 0.08);
    p.headGroup.rotation.z = THREE.MathUtils.lerp(p.headGroup.rotation.z, targetHeadZ, 0.08);

    // Eyes gaze
    p.eyes.forEach((eye) => {
      eye.rotation.y = THREE.MathUtils.lerp(eye.rotation.y, this.pointer.x * 0.28, 0.14);
      eye.rotation.x = THREE.MathUtils.lerp(eye.rotation.x, -this.pointer.y * 0.18, 0.14);
    });

    // Eyelids (blink + smile squint)
    const lidClose = Math.min(1, this.blinkValue + c.eyeSquint * 0.28);
    p.eyelids.forEach((lid) => {
      lid.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.42, 0.06, lidClose);
    });

    // Eyebrows
    p.brows.forEach(({ mesh, side, baseY, baseRotZ }) => {
      mesh.position.y = baseY + c.browUp * 0.014;
      mesh.rotation.z = baseRotZ + side * c.browTilt * 0.35;
    });

    // Blush intensity
    p.blushes.forEach((blush) => {
      blush.material.opacity = c.blush * 0.42;
    });

    // Mouth expression + real-time lip-sync
    const openAmt = Math.min(1, this.speechEnergy * 0.95 + c.mouthO * 0.45);
    p.innerMouth.scale.y = 0.12 + openAmt * 0.95;
    p.innerMouth.scale.x = 1.05 + c.smile * 0.28 - openAmt * 0.15;

    p.upperLip.position.y = 0.005 + openAmt * 0.005 + Math.max(0, c.smile) * 0.003;
    p.lowerLip.position.y = -0.006 - openAmt * 0.015;
    p.mouthGroup.scale.x = 1.0 + c.smile * 0.22;
    p.mouthGroup.rotation.z = c.smile * 0.04;
  }

  _updateRPMAvatar(t) {
    const c = this.currentProfile;

    // Breathing & gentle sway
    if (this.rpmBones.spine) {
      this.rpmBones.spine.rotation.x = Math.sin(t * 1.8) * 0.018;
      this.rpmBones.spine.rotation.y = Math.sin(t * 0.5) * 0.025;
    }

    if (this.rpmBones.head) {
      const speechNod = this.isSpeaking ? Math.sin(t * 5.2) * 0.03 * this.speechEnergy : 0;
      this.rpmBones.head.rotation.y = THREE.MathUtils.lerp(
        this.rpmBones.head.rotation.y,
        this.pointer.x * 0.25,
        0.08
      );
      this.rpmBones.head.rotation.x = THREE.MathUtils.lerp(
        this.rpmBones.head.rotation.x,
        -this.pointer.y * 0.12 + c.headNod + speechNod,
        0.08
      );
      this.rpmBones.head.rotation.z = THREE.MathUtils.lerp(
        this.rpmBones.head.rotation.z,
        c.headTilt,
        0.08
      );
    }

    // ARKit Facial Expressions
    const smilePos = Math.max(0, c.smile);
    const frownPos = Math.max(0, -c.smile);

    this._setMorph('mouthSmileLeft', smilePos, 0.14);
    this._setMorph('mouthSmileRight', smilePos, 0.14);
    this._setMorph('mouthFrownLeft', frownPos, 0.14);
    this._setMorph('mouthFrownRight', frownPos, 0.14);
    this._setMorph('cheekSquintLeft', c.eyeSquint, 0.14);
    this._setMorph('cheekSquintRight', c.eyeSquint, 0.14);
    this._setMorph('browInnerUp', c.browUp, 0.14);
    this._setMorph('browOuterUpLeft', Math.max(0, c.browUp + c.browTilt), 0.14);
    this._setMorph('browOuterUpRight', Math.max(0, c.browUp - c.browTilt), 0.14);

    // Blinking
    this._setMorph('eyeBlinkLeft', this.blinkValue, 0.45);
    this._setMorph('eyeBlinkRight', this.blinkValue, 0.45);

    // Lip-sync (ARKit jawOpen + Oculus Visemes)
    const jaw = Math.min(0.85, this.speechEnergy * 0.72 + c.mouthO * 0.22);
    this._setMorph('jawOpen', jaw, 0.35);

    const visemes = ['viseme_aa', 'viseme_E', 'viseme_I', 'viseme_O', 'viseme_U'];
    visemes.forEach((v, idx) => {
      const val = this.isSpeaking && idx === this.visemeIndex % visemes.length ? this.speechEnergy * 0.8 : 0;
      this._setMorph(v, val, 0.32);
    });
  }
}
