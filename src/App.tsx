/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import Webcam from 'react-webcam';
import { Hands, HAND_CONNECTIONS, Results } from '@mediapipe/hands';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Eraser, 
  Pen, 
  Palette, 
  RefreshCcw, 
  Camera as CameraIcon, 
  Maximize2, 
  Minimize2,
  Settings2,
  Layers
} from 'lucide-react';

// --- Constants & Types ---

const COLORS = [
  '#FF0000', // Red
  '#00FF00', // Green
  '#0000FF', // Blue
  '#FFFF00', // Yellow
  '#FF00FF', // Magenta
  '#00FFFF', // Cyan
  '#FFFFFF', // White
];

type Mode = 'pen' | 'eraser';

interface Point {
  x: number;
  y: number;
  color: string;
  size: number;
  mode: Mode;
}

// --- Components ---

export default function App() {
  const webcamRef = useRef<Webcam>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingCanvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>('pen');
  const [color, setColor] = useState<string>(COLORS[0]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushSize, setBrushSize] = useState(5);
  const [showDebug, setShowDebug] = useState(false);
  const [isReady, setIsReady] = useState(false);

  // Drawing state
  const prevPos = useRef<{ x: number; y: number } | null>(null);

  // UI Regions (Normalized 0-1)
  const regions = {
    colorPicker: { x: 0.05, y: 0.1, w: 0.1, h: 0.1 },
    colorIndicator: { x: 0.16, y: 0.1, w: 0.1, h: 0.1 },
    modeToggle: { x: 0.05, y: 0.22, w: 0.1, h: 0.1 },
    clearCanvas: { x: 0.16, y: 0.22, w: 0.1, h: 0.1 },
  };

  const clearCanvas = () => {
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const onResults = useCallback((results: Results) => {
    // 1. Prepare canvases
    const videoWidth = webcamRef.current?.video?.videoWidth;
    const videoHeight = webcamRef.current?.video?.videoHeight;

    if (!videoWidth || !videoHeight || !canvasRef.current || !drawingCanvasRef.current) return;

    canvasRef.current.width = videoWidth;
    canvasRef.current.height = videoHeight;
    drawingCanvasRef.current.width = videoWidth;
    drawingCanvasRef.current.height = videoHeight;

    const canvasCtx = canvasRef.current.getContext('2d');
    const drawingCtx = drawingCanvasRef.current.getContext('2d');
    if (!canvasCtx || !drawingCtx) return;

    // 2. Clear debug canvas
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, videoWidth, videoHeight);
    
    // Mirror the video for natural interaction
    canvasCtx.translate(videoWidth, 0);
    canvasCtx.scale(-1, 1);

    // 3. Process landmarks
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      const landmarks = results.multiHandLandmarks[0];
      
      // Draw landmarks for debug
      if (showDebug) {
        drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, { color: '#00FF00', lineWidth: 2 });
        drawLandmarks(canvasCtx, landmarks, { color: '#FF0000', lineWidth: 1, radius: 3 });
      }

      // Index finger tip is landmark 8
      const indexTip = landmarks[8];
      const x = (1 - indexTip.x) * videoWidth; // Mirror back for drawing
      const y = indexTip.y * videoHeight;

      // Check for "Click" gesture (Index and Middle finger close together)
      const middleTip = landmarks[12];
      const distance = Math.sqrt(
        Math.pow(indexTip.x - middleTip.x, 2) + 
        Math.pow(indexTip.y - middleTip.y, 2)
      );
      
      const isClicking = distance < 0.05;
      setIsDrawing(isClicking);

      // Check UI Interactions (using index tip)
      const nx = indexTip.x; // Normalized X
      const ny = indexTip.y; // Normalized Y

      // Color Picker Interaction (Right Side)
      if (nx < 0.15 && nx > 0.05 && ny > 0.1 && ny < 0.2) {
        // Cycle colors
        const currentIndex = COLORS.indexOf(color);
        const nextIndex = (currentIndex + 1) % COLORS.length;
        setColor(COLORS[nextIndex]);
      }

      // Mode Toggle Interaction (Right Side)
      if (nx < 0.15 && nx > 0.05 && ny > 0.22 && ny < 0.32) {
        setMode(prev => prev === 'pen' ? 'eraser' : 'pen');
      }

      // Drawing logic
      if (isClicking) {
        drawingCtx.beginPath();
        drawingCtx.lineWidth = brushSize;
        drawingCtx.lineCap = 'round';
        drawingCtx.lineJoin = 'round';
        
        if (mode === 'eraser') {
          drawingCtx.globalCompositeOperation = 'destination-out';
          drawingCtx.strokeStyle = 'rgba(0,0,0,1)';
        } else {
          drawingCtx.globalCompositeOperation = 'source-over';
          drawingCtx.strokeStyle = color;
        }

        if (prevPos.current) {
          drawingCtx.moveTo(prevPos.current.x, prevPos.current.y);
          drawingCtx.lineTo(x, y);
          drawingCtx.stroke();
        }
        prevPos.current = { x, y };
      } else {
        prevPos.current = null;
      }

      // Draw cursor on debug canvas
      canvasCtx.beginPath();
      canvasCtx.arc(x, y, isClicking ? 10 : 15, 0, Math.PI * 2);
      canvasCtx.strokeStyle = mode === 'eraser' ? '#FFFFFF' : color;
      canvasCtx.lineWidth = 3;
      canvasCtx.stroke();
      if (isClicking) {
        canvasCtx.fillStyle = mode === 'eraser' ? 'rgba(255,255,255,0.5)' : color + '88';
        canvasCtx.fill();
      }
    } else {
      prevPos.current = null;
      setIsDrawing(false);
    }

    canvasCtx.restore();
  }, [color, mode, brushSize, showDebug]);

  useEffect(() => {
    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    hands.onResults(onResults);

    if (webcamRef.current?.video) {
      const camera = new Camera(webcamRef.current.video, {
        onFrame: async () => {
          if (webcamRef.current?.video) {
            await hands.send({ image: webcamRef.current.video });
          }
        },
        width: 1280,
        height: 720,
      });
      camera.start();
      setIsReady(true);
    }

    return () => {
      hands.close();
    };
  }, [onResults]);

  return (
    <div className="relative w-full h-screen bg-[#050505] overflow-hidden font-sans text-white">
      {/* Immersive Background */}
      <div className="absolute inset-0 z-0" 
           style={{ background: 'radial-gradient(circle at center, #111 0%, #050505 100%)' }} />
      
      {/* Grid Overlay */}
      <div className="absolute inset-0 z-0 opacity-20 pointer-events-none" 
           style={{ 
             backgroundImage: 'linear-gradient(rgba(0,242,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(0,242,255,0.1) 1px, transparent 1px)',
             backgroundSize: '40px 40px'
           }} />

      {/* Main Viewport */}
      <div className="relative w-full h-full flex items-center justify-center z-10">
        {/* Webcam Feed (Hidden but active) */}
        <Webcam
          ref={webcamRef}
          className="hidden"
          mirrored
          audio={false}
          screenshotFormat="image/jpeg"
          videoConstraints={{ width: 1280, height: 720, facingMode: 'user' }}
          onUserMedia={() => {}}
          onUserMediaError={() => {}}
          screenshotQuality={1}
          imageSmoothing={true}
          forceScreenshotSourceSize={false}
          disablePictureInPicture={true}
        />

        {/* Drawing Canvas */}
        <canvas
          ref={drawingCanvasRef}
          className="absolute inset-0 w-full h-full object-contain z-10"
        />

        {/* Debug/HUD Overlay Canvas */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-contain z-20 pointer-events-none opacity-60"
        />

        {/* HUD Container */}
        <div className="absolute inset-0 z-30 pointer-events-none p-10 grid grid-cols-[1fr_200px] grid-rows-[auto_1fr_auto] gap-6">
          {/* Status Header & Top Controls */}
          <header className="col-span-2 flex justify-between items-start">
            <motion.div 
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="bg-white/5 backdrop-blur-md border border-[#00f2ff] px-6 py-3 rounded shadow-[0_0_20px_rgba(0,242,255,0.2)] pointer-events-auto"
            >
              <h1 className="text-sm uppercase tracking-[0.3em] text-[#00f2ff] font-bold">
                {mode === 'pen' ? 'Pen Mode Active' : 'Eraser Mode Active'}
              </h1>
            </motion.div>

            {/* Top Right Controls */}
            <aside className="flex flex-col items-end gap-3 pointer-events-auto">
              {/* Sensor Detect (Color Picker) */}
              <div className="w-full bg-[#1a1a1a]/80 backdrop-blur-xl border border-[#00f2ff]/40 p-3 rounded-lg flex flex-col justify-between h-[90px] cursor-pointer group hover:border-[#00f2ff] transition-colors">
                <span className="text-[9px] uppercase tracking-wider text-[#00f2ff]/60">Sensor Detect</span>
                <div className="h-8 w-full rounded border-2 border-white mt-1" 
                     style={{ background: 'linear-gradient(45deg, #ff0000, #00ff00, #0000ff)' }} />
                <span className="text-sm font-semibold mt-1">PALETTE</span>
              </div>

              {/* Current State (Active Color) */}
              <div className="w-full bg-[#1a1a1a]/80 backdrop-blur-xl border border-[#00f2ff]/40 p-3 rounded-lg flex flex-col justify-between h-[90px]">
                <span className="text-[9px] uppercase tracking-wider text-[#00f2ff]/60">Current State</span>
                <motion.div 
                  animate={{ backgroundColor: color, boxShadow: `0 0 10px ${color}` }}
                  className="h-8 w-full rounded mt-1" 
                />
                <span className="text-sm font-semibold mt-1 uppercase">{color}</span>
              </div>

              <div className="w-full">
                <button 
                  onClick={() => setMode(prev => prev === 'pen' ? 'eraser' : 'pen')}
                  className="w-full px-4 py-3 text-[11px] uppercase tracking-[0.2em] rounded border-2 bg-[#00f2ff] text-black border-[#00f2ff] font-bold hover:bg-[#00f2ff]/80 transition-all shadow-[0_0_20px_rgba(0,242,255,0.3)]"
                >
                  {mode === 'pen' ? 'Eraser Mode' : 'Pen Mode'}
                </button>
              </div>
            </aside>
          </header>

          {/* Empty Middle Row */}
          <div className="row-start-2" />

          {/* Bottom Row */}
          <div className="row-start-3 self-end flex justify-between items-end w-full col-span-2">
            <div className="font-mono text-xs text-white/50 tracking-widest">
              FPS: 60.0
            </div>
            {/* System Overlay Version Removed */}
          </div>
        </div>

        {/* Gesture Instructions Overlay */}
        <AnimatePresence>
          {!isReady && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black flex flex-col items-center justify-center gap-6"
            >
              <div className="w-24 h-24 border-4 border-white/20 border-t-[#00f2ff] rounded-full animate-spin" />
              <div className="text-center space-y-2">
                <h2 className="text-xl font-bold tracking-[0.3em] uppercase text-[#00f2ff]">Initializing Neural Link</h2>
                <p className="text-xs text-white/40 uppercase tracking-widest">Calibrating camera and hand tracking sensors...</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes pulse-glow {
          0%, 100% { opacity: 0.5; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.05); }
        }
        .hud-scanline {
          background: linear-gradient(to bottom, transparent 50%, rgba(255,255,255,0.02) 50%);
          background-size: 100% 4px;
        }
      `}} />
    </div>
  );
}
