import { useMemo, useRef, useState } from 'react';
import * as Location from 'expo-location';

type TrackPoint = { latitude: number; longitude: number; timestamp: number };

const distanceMeters = (a: TrackPoint, b: TrackPoint) => {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const r = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return r * c;
};

export const useRunTracker = () => {
  const [isTracking, setIsTracking] = useState(false);
  const [path, setPath] = useState<TrackPoint[]>([]);
  const [error, setError] = useState<string | null>(null);

  const watchRef = useRef<Location.LocationSubscription | null>(null);
  const startedAtRef = useRef<number | null>(null);

  const totalDistance = useMemo(() => {
    if (path.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < path.length; i += 1) {
      sum += distanceMeters(path[i - 1], path[i]);
    }
    return sum;
  }, [path]);

  const startRun = async () => {
    setError(null);

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setError('Location permission denied');
      return;
    }

    startedAtRef.current = Date.now();
    setPath([]);
    setIsTracking(true);

    watchRef.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 3000,
        distanceInterval: 10,
      },
      (location) => {
        setPath((prev) => [
          ...prev,
          {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            timestamp: location.timestamp,
          },
        ]);
      },
    );
  };

  const stopRun = async () => {
    watchRef.current?.remove();
    watchRef.current = null;
    setIsTracking(false);

    return {
      path,
      distanceMeters: totalDistance,
      durationSeconds: startedAtRef.current
        ? Math.floor((Date.now() - startedAtRef.current) / 1000)
        : 0,
    };
  };

  return {
    isTracking,
    path,
    totalDistance,
    error,
    startRun,
    stopRun,
  };
};
