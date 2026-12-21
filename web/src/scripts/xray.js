import earcut from "earcut";

const STRIDE = 7;

function rgb(hex) {
  const value = /^#[0-9a-f]{6}$/i.test(hex ?? "") ? hex : "#1e90ff";
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
}

function polygonsOf(geometry) {
  if (geometry?.type === "Polygon") return [geometry.coordinates];
  if (geometry?.type === "MultiPolygon") return geometry.coordinates;
  return [];
}

export function xrayMesh(features, project, { alpha, lift = 0 }) {
  const points = [];
  for (const feature of features) {
    const [r, g, b] = rgb(feature.properties?.color);
    const base = feature.properties?.render_min_height ?? 0;
    const top = (feature.properties?.render_height ?? 0) + lift;
    if (top <= base) continue;
    const push = (lngLat, altitude, shade) => points.push([...project(lngLat, altitude), r * shade, g * shade, b * shade, alpha]);
    for (const polygon of polygonsOf(feature.geometry)) {
      const rings = polygon.map((ring) => ring.slice(0, -1)).filter((ring) => ring.length >= 3);
      if (rings.length === 0) continue;
      const flat = rings.flat();
      const holes = [];
      let offset = 0;
      for (const ring of rings.slice(0, -1)) {
        offset += ring.length;
        holes.push(offset);
      }
      for (const index of earcut(flat.flat(), holes)) push(flat[index], top, 1.1);
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i];
          const c = ring[(i + 1) % ring.length];
          const shade = i % 2 ? 0.75 : 0.9;
          push(a, base, shade);
          push(c, base, shade);
          push(c, top, shade);
          push(a, base, shade);
          push(c, top, shade);
          push(a, top, shade);
        }
      }
    }
  }
  const origin = points.length > 0 ? points[0].slice(0, 3) : [0, 0, 0];
  const vertices = new Float32Array(points.length * STRIDE);
  points.forEach((point, i) => {
    vertices.set([point[0] - origin[0], point[1] - origin[1], point[2] - origin[2], ...point.slice(3)], i * STRIDE);
  });
  return { vertices, origin, count: points.length };
}

export function translated(matrix, [x, y, z]) {
  const result = Array.from(matrix);
  for (let row = 0; row < 4; row++) {
    result[12 + row] = matrix[row] * x + matrix[4 + row] * y + matrix[8 + row] * z + matrix[12 + row];
  }
  return new Float32Array(result);
}

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
in vec3 a_pos;
in vec4 a_color;
out vec4 v_color;
void main() {
  v_color = a_color;
  gl_Position = u_matrix * vec4(a_pos, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 color;
void main() {
  color = vec4(v_color.rgb * v_color.a, v_color.a);
}`;

export function xrayLayer({ id = "buildings-xray", sources, alpha, lift, project }) {
  let map;
  let program;
  let buffer;
  let mesh = { count: 0, origin: [0, 0, 0] };
  const parts = new Map();
  const rebuild = (gl) => {
    mesh = xrayMesh([...parts.values()].flat(), project, { alpha, lift });
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
    map.triggerRepaint();
  };
  return {
    id,
    type: "custom",
    renderingMode: "3d",
    onAdd(target, gl) {
      map = target;
      const shader = (type, source) => {
        const item = gl.createShader(type);
        gl.shaderSource(item, source);
        gl.compileShader(item);
        return item;
      };
      program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      buffer = gl.createBuffer();
      map.on("sourcedata", async (event) => {
        if (!sources.includes(event.sourceId) || !event.isSourceLoaded) return;
        const data = await map.getSource(event.sourceId)?.getData();
        parts.set(event.sourceId, data?.features ?? []);
        rebuild(gl);
      });
    },
    render(gl, options) {
      if (mesh.count === 0) return;
      gl.useProgram(program);
      gl.uniformMatrix4fv(gl.getUniformLocation(program, "u_matrix"), false, translated(options.defaultProjectionData.mainMatrix, mesh.origin));
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const position = gl.getAttribLocation(program, "a_pos");
      const colour = gl.getAttribLocation(program, "a_color");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, STRIDE * 4, 0);
      gl.enableVertexAttribArray(colour);
      gl.vertexAttribPointer(colour, 4, gl.FLOAT, false, STRIDE * 4, 12);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      gl.depthMask(true);
    },
  };
}
