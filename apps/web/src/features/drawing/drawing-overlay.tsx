import { lazyRouteComponent } from "@tanstack/react-router";

export const DrawingOverlay = lazyRouteComponent(() => import("./drawing-canvas"), "DrawingCanvas");

export const preloadDrawingOverlay = () => DrawingOverlay.preload?.();
