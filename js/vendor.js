import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createSfx } from '../sfx.js?v=2';   // ?v= busts stale module caches after a republish

// the game's classic scripts (js/*.js) read these as globals
Object.assign(window, { THREE, GLTFLoader, RoomEnvironment, RoundedBoxGeometry, mergeGeometries, SkeletonUtils, createSfx });
