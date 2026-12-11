// Typed access to places.json.
import raw from "./places.json";
import type { PlacesData } from "../types";

export const places = raw as PlacesData;
