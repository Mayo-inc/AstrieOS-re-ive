// Was AstrieOS von Three.js braucht – gebündelt zu /Res/Lib/three/astrie-three.min.js (siehe bauen.sh).
// Nur ergänzen, was der 3D-Viewer bzw. die 3D-Ebene des Astrie frameworks wirklich benutzt.
export * from 'three';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
export { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
export { STLLoader } from 'three/addons/loaders/STLLoader.js';
export { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
export { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
