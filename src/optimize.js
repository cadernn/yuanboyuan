import * as THREE from 'three';

/**
 * 静态网格合批（Draw Call 治理）
 *
 * 手写建筑/地标都是一个个 new THREE.Mesh，一个园博苑轻松上千次 Draw Call，
 * 并且阴影 pass 还要再来一遍。这里把同一 Group 内"材质相同 + 阴影设置相同"的
 * 静态网格烘焙成单个 BufferGeometry，Draw Call 直接掉一个数量级。
 *
 * 安全约束：
 * - 只处理普通 Mesh（跳过 InstancedMesh / Sprite / 骨骼 / 多材质）
 * - 材质对象保持不变（动画改 material.color 仍然有效）
 * - 可传 shouldSkip 回调，跳过需要独立动画的子树
 */

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

function prepareGeometry(mesh) {
  const geo = mesh.geometry;
  if (!geo || !geo.attributes.position) return null;
  const src = geo.index ? geo.toNonIndexed() : geo;
  const count = src.attributes.position.count;
  if (!count) return null;
  return {
    src,
    count,
    hasNormal: !!src.attributes.normal,
    hasUv: !!src.attributes.uv,
    hasColor: !!src.attributes.color,
    isOwned: src !== geo,
  };
}

/**
 * @param {THREE.Group} group 需要合批的子树
 * @param {(mesh: THREE.Mesh) => boolean} shouldSkip 返回 true 则保留原样
 * @returns {{before:number, after:number}}
 */
export function mergeStaticMeshes(group, shouldSkip = null) {
  const bucket = new Map();
  const victims = [];

  group.updateWorldMatrix(true, true);

  group.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (obj.isSprite) return;
    if (Array.isArray(obj.material)) return;
    if (!obj.material || obj.material.isShaderMaterial) return;
    if (shouldSkip && shouldSkip(obj)) return;
    if (obj.geometry.morphAttributes && Object.keys(obj.geometry.morphAttributes).length) return;

    const prep = prepareGeometry(obj);
    if (!prep) return;

    const key = [
      obj.material.uuid,
      obj.castShadow ? 1 : 0,
      obj.receiveShadow ? 1 : 0,
      prep.hasColor ? 1 : 0,
      obj.renderOrder,
    ].join('|');

    let entry = bucket.get(key);
    if (!entry) {
      entry = {
        material: obj.material,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        renderOrder: obj.renderOrder,
        items: [],
        total: 0,
      };
      bucket.set(key, entry);
    }
    entry.items.push({ mesh: obj, prep });
    entry.total += prep.count;
    victims.push(obj);
  });

  // 只有真正能省下 Draw Call 的组才合批（至少 2 个网格）
  const merged = [];
  for (const entry of bucket.values()) {
    if (entry.items.length < 2) continue;

    const pos = new Float32Array(entry.total * 3);
    const nor = new Float32Array(entry.total * 3);
    const uv = new Float32Array(entry.total * 2);
    const col = new Float32Array(entry.total * 3);

    let offset = 0;
    for (const { mesh, prep } of entry.items) {
      const src = prep.src;
      const p = src.attributes.position;
      const n = src.attributes.normal;
      const u = src.attributes.uv;
      const c = src.attributes.color;

      mesh.updateWorldMatrix(true, false);
      const m = mesh.matrixWorld;
      _nm.getNormalMatrix(m);

      for (let i = 0; i < prep.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(m);
        pos[(offset + i) * 3] = _v.x;
        pos[(offset + i) * 3 + 1] = _v.y;
        pos[(offset + i) * 3 + 2] = _v.z;

        if (n) {
          _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
          nor[(offset + i) * 3] = _n.x;
          nor[(offset + i) * 3 + 1] = _n.y;
          nor[(offset + i) * 3 + 2] = _n.z;
        } else {
          nor[(offset + i) * 3 + 1] = 1;
        }

        if (u) {
          uv[(offset + i) * 2] = u.getX(i);
          uv[(offset + i) * 2 + 1] = u.getY(i);
        }

        if (c) {
          col[(offset + i) * 3] = c.getX(i);
          col[(offset + i) * 3 + 1] = c.getY(i);
          col[(offset + i) * 3 + 2] = c.getZ(i);
        } else {
          col[(offset + i) * 3] = 1;
          col[(offset + i) * 3 + 1] = 1;
          col[(offset + i) * 3 + 2] = 1;
        }
      }
      offset += prep.count;
      if (prep.isOwned) prep.src.dispose();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (entry.items.some((it) => it.prep.hasColor)) {
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    const mesh = new THREE.Mesh(geo, entry.material);
    mesh.castShadow = entry.castShadow;
    mesh.receiveShadow = entry.receiveShadow;
    mesh.renderOrder = entry.renderOrder;
    mesh.matrixAutoUpdate = false;
    merged.push(mesh);
  }

  const mergedSet = new Set(merged.map((m) => m.material.uuid));
  for (const m of merged) {
    group.add(m);
  }
  // 移除已被合并的原始网格
  for (const victim of victims) {
    if (!mergedSet.has(victim.material.uuid)) continue;
    if (victim.parent) victim.parent.remove(victim);
  }

  return { before: victims.length, after: merged.length };
}
