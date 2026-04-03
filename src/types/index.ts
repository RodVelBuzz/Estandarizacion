export type Zone = {
  id: string;
  row: number;
  col: number;
  ownerId: string | null;
  updatedAt: number;
};

export type Run = {
  id?: string;
  userId: string;
  distanceMeters: number;
  durationSeconds: number;
  path: { latitude: number; longitude: number; timestamp: number }[];
  capturedZoneIds: string[];
  createdAt: number;
};

export type AppUser = {
  id: string;
  displayName: string;
  totalDistanceMeters: number;
  territoriesOwned: number;
  runsCount: number;
};
