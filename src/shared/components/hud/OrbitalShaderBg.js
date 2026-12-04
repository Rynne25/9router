"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/shared/hooks/useTheme";
import { useHudPrefs } from "@/shared/hooks/useHudPrefs";

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform float u_time;
uniform vec2 u_resolution;
uniform float u_dark;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 centered = (uv - vec2(0.52, 0.46)) * vec2(aspect, 1.0);
  float dist = length(centered);

  // Subtle organic mesh drift
  float flow = noise(centered * 2.2 + vec2(u_time * 0.025, -u_time * 0.018));
  float flow2 = noise(centered * 4.4 - vec2(u_time * 0.015, u_time * 0.022));
  float field = mix(flow, flow2, 0.42);

  // Soft studio corner ambient washes
  float cornerTopGlow = exp(-length((uv - vec2(0.14, 0.90)) * vec2(aspect, 1.0)) * 2.0);
  float cornerBottomGlow = exp(-length((uv - vec2(0.86, 0.12)) * vec2(aspect, 1.0)) * 2.2);
  float centerAurora = exp(-length((uv - vec2(0.50, 0.96)) * vec2(aspect * 0.7, 1.0)) * 1.9);

  // Procedural film grain to eliminate banding
  float grain = (hash(uv * u_resolution + fract(u_time * 0.1)) - 0.5) * 0.014;

  vec3 baseDark = vec3(0.0157, 0.0275, 0.0706);      // #040712
  vec3 altDark = vec3(0.0353, 0.0588, 0.1333);       // #090F22
  vec3 cobaltGlow = vec3(0.1137, 0.3059, 0.8471);    // #1D4ED8
  vec3 cyanGlow = vec3(0.0235, 0.7137, 0.8314);      // #06B6D4
  vec3 indigoGlow = vec3(0.3098, 0.2745, 0.8980);    // #4F46E5

  vec3 baseLight = vec3(0.9608, 0.9686, 0.9843);     // #F5F7FB
  vec3 altLight = vec3(0.9216, 0.9412, 0.9725);      // #EBF0F8
  vec3 sapphireLight = vec3(0.3882, 0.4000, 0.9451); // #6366F1

  vec3 darkColor = mix(baseDark, altDark, field * 0.55 + (1.0 - uv.y) * 0.45);
  darkColor += cobaltGlow * (0.045 * exp(-dist * 1.9) + centerAurora * 0.055);
  darkColor += cyanGlow * (cornerTopGlow * 0.040);
  darkColor += indigoGlow * (cornerBottomGlow * 0.045);
  darkColor += grain;

  vec3 lightColor = mix(baseLight, altLight, field * 0.45 + uv.y * 0.35);
  lightColor = mix(lightColor, sapphireLight, 0.020 * exp(-dist * 1.8) + cornerTopGlow * 0.020);
  lightColor = mix(lightColor, sapphireLight, cornerBottomGlow * 0.018);
  lightColor += grain * 0.7;

  vec3 finalColor = mix(lightColor, darkColor, u_dark);
  outColor = vec4(finalColor, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function OrbitalShaderBg() {
  const canvasRef = useRef(null);
  const { isDark } = useTheme();
  const { motionPaused } = useHudPrefs();
  const [webglFailed, setWebglFailed] = useState(false);

  const isDarkRef = useRef(isDark);
  const motionPausedRef = useRef(motionPaused);

  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    motionPausedRef.current = motionPaused;
  }, [motionPaused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl = null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    const posLocation = gl.getAttribLocation(program, "a_position");
    const uTimeLoc = gl.getUniformLocation(program, "u_time");
    const uResLoc = gl.getUniformLocation(program, "u_resolution");
    const uDarkLoc = gl.getUniformLocation(program, "u_dark");

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    gl.useProgram(program);
    gl.enableVertexAttribArray(posLocation);
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);

    const FRAME_INTERVAL_MS = 66;
    let rafId = null;
    let disposed = false;
    let accumulatedTime = 0;
    let lastTimestamp = performance.now();
    let lastDrawTime = 0;

    const resize = () => {
      if (disposed) return;
      // 0.5x CSS resolution preserves smooth ambient gradients while cutting GPU fragment & blur cost
      const width = Math.max(1, Math.floor(window.innerWidth * 0.5));
      const height = Math.max(1, Math.floor(window.innerHeight * 0.5));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };

    const drawFrame = () => {
      if (disposed || gl.isContextLost()) return;
      gl.useProgram(program);
      gl.uniform1f(uTimeLoc, accumulatedTime);
      gl.uniform2f(uResLoc, canvas.width, canvas.height);
      gl.uniform1f(uDarkLoc, isDarkRef.current ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    let scrollResumeTimer = null;
    let scrollPaused = false;

    const handleScrollPause = () => {
      scrollPaused = true;
      if (scrollResumeTimer !== null) clearTimeout(scrollResumeTimer);
      scrollResumeTimer = setTimeout(() => {
        scrollPaused = false;
        scrollResumeTimer = null;
      }, 200);
    };

    const tick = (now) => {
      if (disposed) return;
      if (document.hidden || motionPausedRef.current) {
        rafId = null;
        return;
      }
      if (!scrollPaused && now - lastDrawTime >= FRAME_INTERVAL_MS) {
        const dt = Math.min(0.15, Math.max(0, (now - lastTimestamp) / 1000));
        lastTimestamp = now;
        lastDrawTime = now;
        accumulatedTime += dt;
        drawFrame();
      }
      rafId = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      if (disposed) return;
      drawFrame();
      if (!document.hidden && !motionPausedRef.current) {
        if (rafId === null) {
          lastTimestamp = performance.now();
          rafId = requestAnimationFrame(tick);
        }
      } else {
        stopLoop();
      }
    };

    const handleResize = () => {
      resize();
      drawFrame();
    };

    const handleVisibility = () => {
      syncLoop();
    };

    const handleContextLost = (e) => {
      e.preventDefault();
      stopLoop();
      setWebglFailed(true);
    };

    const handleSyncEvent = () => {
      syncLoop();
    };

    resize();
    syncLoop();

    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("scroll", handleScrollPause, { passive: true, capture: true });
    document.addEventListener("visibilitychange", handleVisibility);
    canvas.addEventListener("webglcontextlost", handleContextLost);
    window.addEventListener("9router-hud-prefs-change", handleSyncEvent);

    // Observe .dark class changes on <html> so single static frame redraws even when motionPaused
    const observer = new MutationObserver(() => {
      drawFrame();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      disposed = true;
      stopLoop();
      if (scrollResumeTimer !== null) clearTimeout(scrollResumeTimer);
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScrollPause, { capture: true });
      document.removeEventListener("visibilitychange", handleVisibility);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      window.removeEventListener("9router-hud-prefs-change", handleSyncEvent);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 liquid-aurora-canvas transform-gpu [contain:strict]"
      >
        <div className="absolute inset-0 hud-grid-overlay opacity-75" />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0 transform-gpu [contain:strict]"
    />
  );
}
