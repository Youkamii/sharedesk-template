"use client";

import { useEffect, useRef } from "react";
import type { WallpaperScene } from "@/lib/wallpapers";
import { SCENES, VERTEX_SHADER, fragmentShader } from "./wallpaper-shader";
import styles from "./desktop.module.css";

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function buildProgram(gl: WebGLRenderingContext, scene: WallpaperScene) {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, fragmentShader(scene)],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "program");
  }
  return program;
}

// 움직이는 배경(#47). 부모가 깔아 둔 고정 그림 위에, 같은 그림을 물결·비·눈과 함께 다시 그린다.
// 그래픽 기능이 없거나 '동작 줄이기'가 켜져 있으면 아무것도 그리지 않아 고정 그림이 그대로 보인다.
export default function AnimatedWallpaper({
  src,
  scene,
}: {
  src: string;
  scene: WallpaperScene;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    // 폰에서는 배경 자리가 감춰져 있다(deskWallpaper) — 그림을 받지도 그리지도 않는다.
    if (!canvas.parentElement?.getClientRects().length) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      powerPreference: "low-power",
    });
    if (!gl) return;
    let frame = 0;
    let stopped = false;
    let draw: ((seconds: number) => void) | null = null;
    let last = -Infinity;
    const interval = 1000 / SCENES[scene].fps;

    function tick(now: number) {
      frame = window.requestAnimationFrame(tick);
      if (now - last < interval - 2) return;
      last = now;
      draw?.(now / 1000);
    }
    // 탭이 가려지면 브라우저가 requestAnimationFrame을 멈춰 준다.
    function sync() {
      window.cancelAnimationFrame(frame);
      canvas.hidden = reduced.matches || !draw;
      if (!canvas.hidden && !stopped) frame = window.requestAnimationFrame(tick);
    }
    // 절전 복귀나 그래픽 재시작으로 화면을 잃으면 고정 그림을 보이다가, 돌아오면 다시 켠다.
    function onLost(event: Event) {
      event.preventDefault();
      draw = null;
      sync();
    }

    let images: HTMLImageElement[] = [];
    function start() {
      if (stopped || !gl || gl.isContextLost() || !images.length) return;
      const program = buildProgram(gl, scene);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      const corner = gl.getAttribLocation(program, "corner");
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      images.forEach((image, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.uniform1i(gl.getUniformLocation(program, unit ? "mask" : "art"), unit);
      });
      const time = gl.getUniformLocation(program, "t");
      draw = (seconds) => {
        gl.uniform1f(time, seconds % 3600);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      sync();
    }

    void Promise.all([
      loadImage(src),
      loadImage(src.replace(/\.\w+$/, "-mask.png")),
    ])
      .then((loaded) => {
        images = loaded;
        start();
      })
      // 고정 그림이 이미 보이므로 알릴 것은 없고, 원인만 남긴다.
      .catch((error) => console.warn("움직이는 배경을 켜지 못했습니다", error));

    reduced.addEventListener("change", sync);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", start);
    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      reduced.removeEventListener("change", sync);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", start);
    };
  }, [scene, src]);

  return (
    <canvas
      ref={canvasRef}
      className={styles.wallpaperMotion}
      width={1536}
      height={1024}
      data-testid="wallpaper-motion"
      hidden
    />
  );
}
