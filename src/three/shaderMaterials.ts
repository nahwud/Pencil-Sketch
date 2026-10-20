import * as THREE from 'three';
import {
  EnvironmentSettings,
  MaterialShaderType,
  PatternSettings,
  ProceduralPatternType,
} from '../types/studio';

const PATTERN_INDEX: Record<ProceduralPatternType, number> = {
  none: 0,
  dot: 1,
  line: 2,
  cross: 3,
  terrazzo: 4,
  stippled: 5,
};

const SHADER_INDEX: Record<MaterialShaderType, number> = {
  shadeless: 0,
  shaded: 1,
  glow: 2,
  cutout: 3,
};

export interface StrokeMaterialParams {
  color: string;
  opacity: number;
  materialShader: MaterialShaderType;
  pattern: PatternSettings;
  selected?: boolean;
  env: EnvironmentSettings;
}

export function createStrokeShaderMaterial(
  params: StrokeMaterialParams
): THREE.ShaderMaterial {
  const azRad = (params.env.lightAzimuth * Math.PI) / 180;
  const altRad = (params.env.lightAltitude * Math.PI) / 180;
  const lightDir = new THREE.Vector3(
    Math.cos(altRad) * Math.sin(azRad),
    Math.sin(altRad),
    Math.cos(altRad) * Math.cos(azRad)
  ).normalize();

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(params.color) },
      uBgColor: { value: new THREE.Color(params.env.bgColor) },
      uLightColor: { value: new THREE.Color(params.env.lightColor) },
      uLightIntensity: { value: params.env.lightIntensity },
      uLightDir: { value: lightDir },
      uOpacity: { value: params.opacity },
      uShaderMode: { value: SHADER_INDEX[params.materialShader] },
      uPatternType: { value: PATTERN_INDEX[params.pattern.type] },
      uPatternIntensity: { value: params.pattern.intensity },
      uPatternAngle: { value: (params.pattern.angle * Math.PI) / 180 },
      uPatternContrast: { value: params.pattern.contrast },
      uToon: { value: params.env.toonShading ? 1.0 : 0.0 },
      uBloomBoost: { value: params.env.bloomIntensity },
      uSelected: { value: params.selected ? 1.0 : 0.0 },
      uFogEnabled: { value: params.env.fogEnabled ? 1.0 : 0.0 },
      uFogDensity: { value: params.env.fogDensity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying float vViewDepth;

      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uBgColor;
      uniform vec3 uLightColor;
      uniform float uLightIntensity;
      uniform vec3 uLightDir;
      uniform float uOpacity;
      uniform int uShaderMode;
      uniform int uPatternType;
      uniform float uPatternIntensity;
      uniform float uPatternAngle;
      uniform float uPatternContrast;
      uniform float uToon;
      uniform float uBloomBoost;
      uniform float uSelected;
      uniform float uFogEnabled;
      uniform float uFogDensity;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying float vViewDepth;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      vec2 rotateUV(vec2 uv, float angle) {
        float c = cos(angle);
        float s = sin(angle);
        return mat2(c, -s, s, c) * uv;
      }

      float computeProceduralPattern(vec2 rawUv) {
        if (uPatternType == 0) return 1.0;
        vec2 p = rotateUV(rawUv * vec2(28.0, 8.0), uPatternAngle);
        float pat = 1.0;

        if (uPatternType == 1) {
          // Dot pattern
          vec2 f = fract(p) - 0.5;
          float d = length(f);
          pat = 1.0 - smoothstep(0.32 - 0.08 * uPatternContrast, 0.36, d);
        } else if (uPatternType == 2) {
          // Line hatch pattern
          float wave = abs(fract(p.y * 1.6) - 0.5) * 2.0;
          pat = smoothstep(0.45 / max(0.2, uPatternContrast), 0.55, wave);
        } else if (uPatternType == 3) {
          // Cross-hatch pattern
          float w1 = abs(fract(p.x * 1.3) - 0.5) * 2.0;
          float w2 = abs(fract(p.y * 1.3) - 0.5) * 2.0;
          float m = min(w1, w2);
          pat = 1.0 - smoothstep(0.28, 0.34 / max(0.2, uPatternContrast), m);
        } else if (uPatternType == 4) {
          // Terrazzo Voronoi chips
          vec2 i = floor(p * 0.85);
          vec2 f = fract(p * 0.85);
          float minDist = 1.0;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 neighbor = vec2(float(x), float(y));
              vec2 pt = vec2(hash21(i + neighbor), hash21(i + neighbor + 17.0));
              vec2 diff = neighbor + pt - f;
              minDist = min(minDist, length(diff));
            }
          }
          pat = step(0.38 / max(0.3, uPatternContrast), minDist);
        } else if (uPatternType == 5) {
          // Stippled dot noise
          float n = hash21(floor(p * 5.0));
          pat = step(0.42 / max(0.3, uPatternContrast), n);
        }

        return mix(1.0, pat, uPatternIntensity);
      }

      void main() {
        float patMask = computeProceduralPattern(vUv);
        float alpha = uOpacity * mix(0.25, 1.0, patMask);
        if (alpha < 0.02) discard;

        vec3 baseCol = uColor;
        // Subtle dark/light modulation from procedural pattern
        baseCol = mix(baseCol * 0.62, baseCol, patMask);

        vec3 finalColor = baseCol;

        if (uShaderMode == 0) {
          // Shadeless
          finalColor = baseCol;
        } else if (uShaderMode == 1) {
          // Shaded with directional light + hemisphere ambient + optional Toon
          vec3 N = normalize(vNormal);
          float ndl = dot(N, normalize(uLightDir)) * 0.5 + 0.5;
          if (uToon > 0.5) {
            ndl = floor(ndl * 3.5) / 3.0;
          }
          vec3 ambient = baseCol * 0.42;
          vec3 diffuse = baseCol * uLightColor * ndl * uLightIntensity * 0.78;
          finalColor = ambient + diffuse;
        } else if (uShaderMode == 2) {
          // Glow (emissive + Fresnel core)
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormal))), 2.0);
          float glowFactor = 1.15 + 0.45 * uBloomBoost;
          finalColor = baseCol * glowFactor + vec3(0.28, 0.32, 0.38) * fresnel * (0.6 + uBloomBoost * 0.5);
        } else if (uShaderMode == 3) {
          // Cutout: masks stroke directly to the background color
          finalColor = uBgColor;
          alpha = uOpacity;
        }

        if (uSelected > 0.5) {
          float pulse = 0.55;
          finalColor = mix(finalColor, vec3(1.0, 0.62, 0.18), pulse * 0.45);
        }

        if (uFogEnabled > 0.5) {
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vViewDepth * vViewDepth * 0.015);
          finalColor = mix(finalColor, uBgColor, clamp(fogFactor, 0.0, 1.0));
        }

        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: params.opacity > 0.15,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function createGuideSurfaceMaterial(
  opacity: number,
  isActive: boolean
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: opacity },
      uActive: { value: isActive ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uActive;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        if (uOpacity <= 0.005) discard;

        // Crisp architectural UV section grid
        vec2 gridMajor = abs(fract(vUv * 8.0 - 0.5) - 0.5) / fwidth(vUv * 8.0);
        float lineMajor = min(gridMajor.x, gridMajor.y);
        float majorMask = 1.0 - min(lineMajor, 1.0);

        vec2 gridMinor = abs(fract(vUv * 32.0 - 0.5) - 0.5) / fwidth(vUv * 32.0);
        float lineMinor = min(gridMinor.x, gridMinor.y);
        float minorMask = 1.0 - min(lineMinor, 1.0);

        // Border frame
        float border = step(vUv.x, 0.012) + step(0.988, vUv.x) + step(vUv.y, 0.012) + step(0.988, vUv.y);
        border = clamp(border, 0.0, 1.0);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormal))), 2.2);

        vec3 baseTint = mix(vec3(0.24, 0.34, 0.48), vec3(0.18, 0.52, 0.78), uActive);
        vec3 gridCol = mix(vec3(0.55, 0.70, 0.88), vec3(0.45, 0.85, 1.0), uActive);
        vec3 orangeBase = vec3(1.0, 0.42, 0.16);

        // Highlight vUv.y < 0.025 as the orange origin baseline edge on the surface
        float originEdge = 1.0 - smoothstep(0.0, 0.025, vUv.y);

        vec3 col = baseTint;
        col = mix(col, gridCol, minorMask * 0.25 + majorMask * 0.65);
        col = mix(col, gridCol * 1.2, border * 0.7);
        col = mix(col, orangeBase, originEdge * 0.9);
        col += gridCol * fresnel * 0.35;

        float finalAlpha = uOpacity * (0.24 + minorMask * 0.14 + majorMask * 0.38 + border * 0.45 + originEdge * 0.65 + fresnel * 0.18);
        gl_FragColor = vec4(col, clamp(finalAlpha, 0.0, 0.92));
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    extensions: {
      derivatives: true,
    } as any,
  });
}
