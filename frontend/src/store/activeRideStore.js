import { create } from 'zustand';

export const useActiveRideStore = create((set) => ({
  activeRide: null, // { rideId, status, from, to, driver, etaInfo, isDriver }
  setActiveRide: (rideData) => set({ activeRide: rideData }),
  updateActiveRideEta: (etaInfo) =>
    set((state) => ({
      activeRide: state.activeRide ? { ...state.activeRide, etaInfo } : null,
    })),
  updateActiveRideStatus: (status) =>
    set((state) => ({
      activeRide: state.activeRide ? { ...state.activeRide, status } : null,
    })),
  clearActiveRide: () => set({ activeRide: null }),
}));
