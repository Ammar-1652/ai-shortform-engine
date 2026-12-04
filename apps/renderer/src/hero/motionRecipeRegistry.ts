/** Local, deterministic registry for the admitted editorial motion recipes. */

import { GENERATED_MOTION_RECIPE_ROUTES } from "./motionRecipeRoutes.generated.js";

export type MotionRecipeRoute = {
  componentId: string;
  fallbackComponentId: string;
  recipeVersion: string;
  recipeSha256: string;
};

const ROUTES: Record<string, MotionRecipeRoute> = GENERATED_MOTION_RECIPE_ROUTES;

export function motionRecipeRoute(recipeId: string): MotionRecipeRoute {
  const route = ROUTES[recipeId];
  if (!route) throw new Error(`unsupported production motion recipe ${recipeId}`);
  return route;
}

export function validateMotionRecipes(recipeIds: readonly string[], catalogSha256?: string): void {
  for (const recipeId of recipeIds) motionRecipeRoute(recipeId);
  if (recipeIds.length > 0 && !/^[0-9a-f]{64}$/.test(catalogSha256 ?? "")) {
    throw new Error("production motion recipes require a verified catalog fingerprint");
  }
}

