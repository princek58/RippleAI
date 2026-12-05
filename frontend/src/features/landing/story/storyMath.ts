/**
 * storyMath.ts
 *
 * Pure tested mathematical functions for Landing V2 Vertical Zigzag Story.
 * Single source of truth for vertical story constants, central line wave geometry,
 * SVG path generation, node positions, lit counts, active chapter detection,
 * and progress mapping.
 */

import type { Chapter } from './chapters.js';

/**
 * Height multiplier for each chapter section in viewport height units (dvh).
 * 1.8 dvh per chapter section provides smooth sticky engagement and scrub range.
 */
export const CHAPTER_SCROLL = 1.8;

export const CHAPTERS_COUNT = 8;
export const LINE_AMPLITUDE_DESKTOP = 16; // 16px gentle sinusoidal wave amplitude
export const LINE_AMPLITUDE_MOBILE = 0;   // straight vertical line on mobile
export const COMET_TRAIL_LENGTH = 120;     // 120px trail above the travelling circle

/**
 * Computes the X coordinate of the center line at a given vertical position Y.
 * Pure function: lineX(y) = center + amplitude * sin(2 * pi * y / wavelength)
 */
export function lineX(
  y: number,
  center: number,
  amplitude: number = LINE_AMPLITUDE_DESKTOP,
  wavelength: number = 1620
): number {
  if (amplitude === 0 || wavelength <= 0) {
    return center;
  }
  return center + amplitude * Math.sin((2 * Math.PI * y) / wavelength);
}

/**
 * Generates an SVG path data string sampled along lineX from y = 0 to y = totalHeight.
 */
export function buildPathData(
  totalHeight: number,
  center: number,
  amplitude: number = LINE_AMPLITUDE_DESKTOP,
  wavelength: number = 1620,
  sampleStep: number = 32
): string {
  if (totalHeight <= 0) return '';
  const points: string[] = [];
  const startX = lineX(0, center, amplitude, wavelength);
  points.push(`M ${startX.toFixed(2)} 0`);

  for (let y = sampleStep; y < totalHeight; y += sampleStep) {
    const x = lineX(y, center, amplitude, wavelength);
    points.push(`L ${x.toFixed(2)} ${y.toFixed(2)}`);
  }

  const endX = lineX(totalHeight, center, amplitude, wavelength);
  points.push(`L ${endX.toFixed(2)} ${totalHeight.toFixed(2)}`);

  return points.join(' ');
}

/**
 * Computes the vertical middle coordinates (Y) in page coordinates for each chapter node.
 * Each node sits at the vertical middle position of the chapter scene:
 * sectionTop + sectionHeight * 0.5.
 */
export function nodeYs(sectionTops: number[], sectionHeight: number): number[] {
  if (!sectionTops || sectionTops.length === 0) return [];
  const half = sectionHeight * 0.5;
  return sectionTops.map((top) => top + half);
}

/**
 * Counts how many nodes are lit based on travelling circle vertical position.
 * A node is lit when circleY >= nodeY.
 * Returns an integer in [0, nodeYs.length].
 */
export function litCount(circleY: number, nodeYList: number[]): number {
  if (!nodeYList || nodeYList.length === 0) return 0;
  let count = 0;
  for (let i = 0; i < nodeYList.length; i++) {
    if (circleY >= nodeYList[i]) {
      count++;
    }
  }
  return count;
}

/**
 * Determines the currently active chapter by finding the nearest node to circleY.
 */
export function activeChapter(
  circleY: number,
  nodeYList: number[],
  chapters: readonly Chapter[]
): string {
  if (!chapters || chapters.length === 0) return '';
  if (!nodeYList || nodeYList.length === 0) return chapters[0].id;

  let nearestIdx = 0;
  let minDiff = Math.abs(circleY - nodeYList[0]);

  for (let i = 1; i < nodeYList.length; i++) {
    const diff = Math.abs(circleY - nodeYList[i]);
    if (diff < minDiff) {
      minDiff = diff;
      nearestIdx = i;
    }
  }

  return chapters[Math.min(nearestIdx, chapters.length - 1)].id;
}

/**
 * Maps a progress value q in [0, 1] from range [from, to] into a clamped [0, 1] range.
 * Used to smoothly drive visual entrance (0..0.2), scrubbed effects (0.2..0.9), and resting state (0.9..1).
 */
export function mapProgress(q: number, from: number, to: number): number {
  if (to <= from) return q >= to ? 1 : 0;
  const clamped = Math.max(from, Math.min(to, q));
  return (clamped - from) / (to - from);
}
