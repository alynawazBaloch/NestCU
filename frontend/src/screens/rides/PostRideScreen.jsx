import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  TouchableOpacity,
  Switch,
  Modal,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import NestCUMap from '../../components/common/NestCUMap';
import MapErrorBoundary from '../../components/maps/MapErrorBoundary';
import {
  CAMPUS_DEFAULT_COORDS,
  CAMPUS_DEFAULT_REGION,
  getSafeCurrentPosition,
  isValidCoordPair,
  resolveSafeCoords,
} from '../../utils/locationHelper';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import AnimatedInput from '../../components/animated/AnimatedInput';
import AnimatedButton from '../../components/animated/AnimatedButton';
import SuccessLottie from '../../components/animated/SuccessLottie';
import Toast from '../../components/animated/Toast';
import api from '../../utils/api';
import { invalidateCache } from '../../utils/queryCache';
import { useAuthStore } from '../../store/authStore';
import LocationPicker from '../../components/maps/LocationPicker';
import GlassCard from '../../components/glass/GlassCard';
import DateTimePickerModal from '../../components/rides/DateTimePickerModal';

const FREQUENT_ROUTES_STORAGE_KEY = 'nestcu_frequent_routes';
const RECURRING_OPTIONS = [
  { key: 'none', label: 'Single Trip' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekdays', label: 'Mon-Fri' },
  { key: 'weekly', label: 'Weekly' }
];

const COMMON_COLORS = ['White', 'Silver', 'Black', 'Grey', 'Blue', 'Red', 'Other'];

export default function PostRideScreen({ navigation }) {
  const toastRef = useRef(null);
  const mapRef = useRef(null);
  const { user, setUser } = useAuthStore();

  const [from, setFrom] = useState(null); // { address, lat, lng }
  const [to, setTo] = useState(null);     // { address, lat, lng }
  const [showFromPicker, setShowFromPicker] = useState(false);
  const [showToPicker, setShowToPicker] = useState(false);
  const [hasLocationPermission, setHasLocationPermission] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [mapRegion, setMapRegion] = useState(CAMPUS_DEFAULT_REGION);

  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);

  // Vehicle Details State
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleColor, setVehicleColor] = useState('White');
  const [customColor, setCustomColor] = useState('');
  const [plateNumber, setPlateNumber] = useState('');

  // Gender Preference State
  const [sameGenderOnly, setSameGenderOnly] = useState(false);
  const [showGenderPrompt, setShowGenderPrompt] = useState(false);
  const [selectedGenderForPrompt, setSelectedGenderForPrompt] = useState('male');
  const [savingGender, setSavingGender] = useState(false);

  const [seats, setSeats] = useState(3);
  const [isFree, setIsFree] = useState(false);
  const [fare, setFare] = useState('150');
  const [splitFare, setSplitFare] = useState(false);
  const [recurringType, setRecurringType] = useState('none');

  const [frequentRoutes, setFrequentRoutes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);

  const [fromError, setFromError] = useState('');
  const [toError, setToError] = useState('');
  const [dateError, setDateError] = useState('');
  const [timeError, setTimeError] = useState('');
  const [fareError, setFareError] = useState('');
  const [vehicleModelError, setVehicleModelError] = useState('');
  const [plateNumberError, setPlateNumberError] = useState('');

  // Request foreground permission & center route preview map safely
  useEffect(() => {
    let active = true;
    (async () => {
      const res = await getSafeCurrentPosition({
        accuracy: Location.Accuracy.Balanced,
        onLastKnownPosition: (lastCoords) => {
          if (!active) return;
          setHasLocationPermission(true);
          setUserLocation({ latitude: lastCoords.latitude, longitude: lastCoords.longitude });
          const fastReg = {
            latitude: lastCoords.latitude,
            longitude: lastCoords.longitude,
            latitudeDelta: 0.015,
            longitudeDelta: 0.015,
          };
          setMapRegion(fastReg);
          mapRef.current?.animateToRegion?.(fastReg, 400);
        },
      });
      if (!active) return;
      setHasLocationPermission(Boolean(res.granted));
      if (!res.isFallback && isValidCoordPair(res.coords?.latitude, res.coords?.longitude)) {
        setUserLocation({ latitude: res.coords.latitude, longitude: res.coords.longitude });
        const gpsReg = {
          latitude: res.coords.latitude,
          longitude: res.coords.longitude,
          latitudeDelta: 0.015,
          longitudeDelta: 0.015,
        };
        setMapRegion(gpsReg);
        mapRef.current?.animateToRegion?.(gpsReg, 500);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load frequent routes from AsyncStorage
  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(FREQUENT_ROUTES_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            setFrequentRoutes(parsed);
          }
        }
      } catch (e) {
        // Fallback
      }
    })();
  }, []);

  const saveFrequentRoute = async (fromVal, toVal) => {
    try {
      if (!fromVal || !toVal) return;
      const fromAddr = typeof fromVal === 'object' ? fromVal.address : fromVal;
      const toAddr = typeof toVal === 'object' ? toVal.address : toVal;
      const newEntry = {
        from: fromAddr,
        to: toAddr,
        label: `${fromAddr.slice(0, 12)} ➔ ${toAddr.slice(0, 12)}`
      };
      const filtered = frequentRoutes.filter(r => r.from !== newEntry.from || r.to !== newEntry.to);
      const updated = [newEntry, ...filtered].slice(0, 3);
      setFrequentRoutes(updated);
      await AsyncStorage.setItem(FREQUENT_ROUTES_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      // Ignore storage error
    }
  };

  const applyFrequentRoute = (route) => {
    setFrom({ address: route.from, lat: 33.7660, lng: 72.3600 });
    setTo({ address: route.to, lat: 33.7680, lng: 72.3650 });
  };

  const handleGenderToggle = (val) => {
    if (val) {
      // Prompt gender selection every time the user enables this safety preference
      setSelectedGenderForPrompt(user?.gender && user.gender !== 'unspecified' ? user.gender : 'male');
      setShowGenderPrompt(true);
    } else {
      setSameGenderOnly(false);
    }
  };

  const handleSaveGenderPrompt = async () => {
    setSavingGender(true);
    try {
      const res = await api.put('/profile/me', { gender: selectedGenderForPrompt });
      if (res.data?.user) {
        setUser(res.data.user);
      }
      setSameGenderOnly(true);
      setShowGenderPrompt(false);
      toastRef.current?.show(`Safety preference active: ${selectedGenderForPrompt === 'female' ? 'Female' : 'Male'} passengers only`, 'success');
    } catch (err) {
      toastRef.current?.show('Failed to update gender preference', 'error');
    } finally {
      setSavingGender(false);
    }
  };

  const validate = () => {
    let valid = true;
    setFromError('');
    setToError('');
    setDateError('');
    setTimeError('');
    setFareError('');
    setVehicleModelError('');
    setPlateNumberError('');

    const fromAddress = typeof from === 'object' ? from?.address : from;
    const toAddress = typeof to === 'object' ? to?.address : to;

    if (!fromAddress) { setFromError('Departure point is required'); valid = false; }
    if (!toAddress) { setToError('Destination point is required'); valid = false; }
    if (fromAddress && toAddress && fromAddress.trim().toLowerCase() === toAddress.trim().toLowerCase()) {
      setToError('Departure and destination cannot be identical');
      valid = false;
    }

    if (!date) { 
      setDateError('Date is required'); 
      valid = false; 
    } else {
      const d = new Date(date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (isNaN(d.getTime())) {
        setDateError('Please select a valid date');
        valid = false;
      } else if (d < today) {
        setDateError('Ride date cannot be in the past');
        valid = false;
      }
    }

    if (!time) { setTimeError('Departure time is required'); valid = false; }

    // Vehicle validation
    if (!vehicleModel.trim()) {
      setVehicleModelError('Vehicle model is required (e.g. Suzuki Cultus, Honda CD70)');
      valid = false;
    }

    const cleanPlate = plateNumber.trim();
    if (!cleanPlate) {
      setPlateNumberError('Plate number is required (e.g. LEA-1234 or ABC-123)');
      valid = false;
    } else if (cleanPlate.length < 4) {
      setPlateNumberError('Please enter a valid vehicle registration plate');
      valid = false;
    }

    if (!isFree) {
      if (!fare) { setFareError('Fare amount is required'); valid = false; }
      else if (parseFloat(fare) < 0) { setFareError('Fare cannot be negative'); valid = false; }
    }

    return valid;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);

    const activeColor = vehicleColor === 'Other' ? (customColor.trim() || 'Custom') : vehicleColor;

    try {
      const payload = {
        from,
        to,
        date,
        time,
        seats: parseInt(seats, 10),
        fare: isFree ? 0 : parseFloat(fare),
        splitFare,
        recurringType,
        vehicleModel: vehicleModel.trim(),
        vehicleColor: activeColor,
        plateNumber: plateNumber.trim().toUpperCase(),
        genderPreference: sameGenderOnly ? 'same_gender_only' : 'any'
      };

      const response = await api.post('/rides', payload);

      invalidateCache('rides');
      invalidateCache('home');
      invalidateCache('explore');
      await saveFrequentRoute(from, to);

      setLoading(false);
      setShowSuccessAnim(true);

      setTimeout(() => {
        navigation.replace('RideDetail', { id: response.data.ride._id });
      }, 1500);
    } catch (error) {
      setLoading(false);
      const msg = error.response?.data?.error || 'Failed to offer ride. Please try again.';
      toastRef.current?.show(msg, 'error');
    }
  };

  const fromAddressText = typeof from === 'object' ? from?.address : (from || '');
  const toAddressText = typeof to === 'object' ? to?.address : (to || '');

  const isFormFilled = Boolean(
    fromAddressText &&
    toAddressText &&
    date &&
    time &&
    seats > 0 &&
    (isFree || (fare !== '' && parseFloat(fare) >= 0))
  );

  const formattedDateDisplay = date ? (() => {
    try {
      const d = new Date(date);
      return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    } catch (e) {
      return date;
    }
  })() : '';

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: spacing.xs }}>
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Offer a Ride</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
          {/* Quick Frequent Routes */}
          {frequentRoutes.length > 0 && (
            <View style={styles.frequentSection}>
              <Text style={styles.frequentHeader}>⚡ Quick Pick From History:</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingVertical: 4 }}>
                {frequentRoutes.map((fr, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={styles.frequentChip}
                    onPress={() => applyFrequentRoute(fr)}
                    activeOpacity={0.8}
                  >
                    <Feather name="repeat" size={12} color={colors.primary} style={{ marginRight: 4 }} />
                    <Text style={styles.frequentChipText} numberOfLines={1}>{fr.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          <GlassCard style={styles.formCard}>
            {/* From */}
            <TouchableOpacity style={styles.selector} onPress={() => setShowFromPicker(true)} activeOpacity={0.8}>
              <Text style={styles.selectorLabel}>From (Departure Location)</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Feather name="map-pin" size={18} color={colors.primary} style={{ marginRight: 8 }} />
                <Text style={[styles.selectorValue, !fromAddressText && { color: colors.textSecondary }]} numberOfLines={1}>
                  {fromAddressText || 'Pick on map or enter address...'}
                </Text>
              </View>
              {fromError ? <Text style={styles.errorText}>{fromError}</Text> : null}
            </TouchableOpacity>

            {/* To */}
            <TouchableOpacity style={styles.selector} onPress={() => setShowToPicker(true)} activeOpacity={0.8}>
              <Text style={styles.selectorLabel}>To (Destination Location)</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Feather name="navigation" size={18} color={colors.accent} style={{ marginRight: 8 }} />
                <Text style={[styles.selectorValue, !toAddressText && { color: colors.textSecondary }]} numberOfLines={1}>
                  {toAddressText || 'Pick on map or enter address...'}
                </Text>
              </View>
              {toError ? <Text style={styles.errorText}>{toError}</Text> : null}
            </TouchableOpacity>

            {/* Route Map Preview */}
            {(() => {
              const pickupCoords = resolveSafeCoords(from?.lat, from?.lng, CAMPUS_DEFAULT_COORDS);
              const destCoords = resolveSafeCoords(to?.lat, to?.lng, CAMPUS_DEFAULT_COORDS);
              const activeRegion = isValidCoordPair(mapRegion?.latitude, mapRegion?.longitude)
                ? mapRegion
                : CAMPUS_DEFAULT_REGION;
              const hasCustomPickup = isValidCoordPair(from?.lat, from?.lng);
              const hasCustomDest = isValidCoordPair(to?.lat, to?.lng);

              const markers = [
                {
                  id: 'pickup',
                  latitude: pickupCoords.latitude,
                  longitude: pickupCoords.longitude,
                  title: hasCustomPickup ? 'Pickup' : 'COMSATS Attock Campus',
                  description: fromAddressText || CAMPUS_DEFAULT_COORDS.address,
                  color: '#10B981',
                  label: 'Pickup',
                },
                {
                  id: 'dropoff',
                  latitude: destCoords.latitude,
                  longitude: destCoords.longitude,
                  title: 'Destination',
                  description: toAddressText || CAMPUS_DEFAULT_COORDS.address,
                  color: '#EF4444',
                  label: 'Drop-off',
                },
              ];

              return (
                <View style={styles.routeMapCard}>
                  <MapErrorBoundary fallbackTitle="Route Preview Unavailable" fallbackCoords={pickupCoords}>
                    <NestCUMap
                      ref={mapRef}
                      center={{ latitude: activeRegion.latitude, longitude: activeRegion.longitude }}
                      zoom={15}
                      height={220}
                      style={StyleSheet.absoluteFillObject}
                      markers={markers}
                      userLocation={hasLocationPermission ? userLocation : null}
                      routeCoordinates={hasCustomPickup && hasCustomDest ? [pickupCoords, destCoords] : []}
                      routeColor={colors.primary}
                      onRegionChangeComplete={(r) => {
                        if (isValidCoordPair(r?.latitude, r?.longitude)) {
                          setMapRegion((prev) => ({
                            ...prev,
                            latitude: r.latitude,
                            longitude: r.longitude,
                          }));
                        }
                      }}
                    />
                  </MapErrorBoundary>
                </View>
              );
            })()}

            {/* Interactive Date & Time Pickers */}
            <View style={styles.row}>
              {/* Date Selector */}
              <TouchableOpacity
                style={[styles.pickerSelectorBox, dateError && styles.pickerSelectorBoxError]}
                onPress={() => setShowDatePicker(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.pickerSelectorLabel}>Ride Date</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                  <Feather name="calendar" size={16} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={[styles.pickerSelectorValue, !date && { color: colors.textSecondary }]} numberOfLines={1}>
                    {formattedDateDisplay || 'Select date'}
                  </Text>
                </View>
                {dateError ? <Text style={styles.errorText}>{dateError}</Text> : null}
              </TouchableOpacity>

              <View style={{ width: spacing.md }} />

              {/* Time Selector */}
              <TouchableOpacity
                style={[styles.pickerSelectorBox, timeError && styles.pickerSelectorBoxError]}
                onPress={() => setShowTimePicker(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.pickerSelectorLabel}>Departure Time</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                  <Feather name="clock" size={16} color={colors.accent} style={{ marginRight: 6 }} />
                  <Text style={[styles.pickerSelectorValue, !time && { color: colors.textSecondary }]} numberOfLines={1}>
                    {time || 'Select time'}
                  </Text>
                </View>
                {timeError ? <Text style={styles.errorText}>{timeError}</Text> : null}
              </TouchableOpacity>
            </View>

            {/* Vehicle Details Section */}
            <View style={styles.optionSection}>
              <View style={styles.sectionHeaderRow}>
                <Feather name="truck" size={16} color={colors.primary} />
                <Text style={styles.sectionTitle}>Vehicle Details</Text>
              </View>
              <Text style={styles.sectionSub}>Helps students identify your vehicle upon arrival</Text>

              <AnimatedInput
                label="Vehicle Model"
                value={vehicleModel}
                onChangeText={(t) => { setVehicleModel(t); setVehicleModelError(''); }}
                placeholder="e.g. Suzuki Cultus, Honda City, CD 70"
                error={vehicleModelError}
              />

              <Text style={styles.subFieldLabel}>Vehicle Color</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colorPaletteRow}>
                {COMMON_COLORS.map((col) => (
                  <TouchableOpacity
                    key={col}
                    style={[
                      styles.colorChip,
                      vehicleColor === col && styles.colorChipActive
                    ]}
                    onPress={() => setVehicleColor(col)}
                  >
                    <Text style={[styles.colorChipText, vehicleColor === col && styles.colorChipTextActive]}>
                      {col}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {vehicleColor === 'Other' && (
                <AnimatedInput
                  label="Specify Color"
                  value={customColor}
                  onChangeText={setCustomColor}
                  placeholder="e.g. Maroon, Metallic Bronze"
                />
              )}

              <AnimatedInput
                label="Registration Plate Number"
                value={plateNumber}
                onChangeText={(t) => { setPlateNumber(t.toUpperCase()); setPlateNumberError(''); }}
                placeholder="e.g. LEA-1234, ABC-123, ICT-55"
                autoCapitalize="characters"
                error={plateNumberError}
              />
              <Text style={styles.hintText}>💡 Format hint: City/District code followed by number (e.g. LEA-1234 or ABC-123)</Text>
            </View>

            {/* Safety & Preferences: Same Gender Only */}
            <View style={styles.optionSection}>
              <View style={styles.sectionHeaderRow}>
                <Feather name="shield" size={16} color={colors.accent} />
                <Text style={styles.sectionTitle}>Safety & Preferences</Text>
              </View>

              <TouchableOpacity 
                style={styles.toggleRow}
                activeOpacity={0.8}
                onPress={() => handleGenderToggle(!sameGenderOnly)}
              >
                <View style={{ flex: 1, marginRight: spacing.sm }}>
                  <Text style={styles.toggleTitle}>Same-gender passengers only</Text>
                  <Text style={styles.toggleSub}>
                    {sameGenderOnly && user?.gender && user.gender !== 'unspecified'
                      ? `Active: Only ${user.gender === 'female' ? 'Female' : 'Male'} students can request this ride. (Tap to change)`
                      : 'Restrict ride requests exclusively to students who share your gender.'}
                  </Text>
                </View>
                <Switch
                  value={sameGenderOnly}
                  onValueChange={handleGenderToggle}
                  trackColor={{ false: colors.border, true: colors.accentLight }}
                  thumbColor={sameGenderOnly ? colors.accent : colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            {/* Recurring Ride Selector */}
            <View style={styles.optionSection}>
              <View style={styles.sectionHeaderRow}>
                <Feather name="repeat" size={16} color={colors.primary} />
                <Text style={styles.sectionTitle}>Repeat This Ride</Text>
              </View>
              <Text style={styles.sectionSub}>Auto-schedule future occurrences for regular daily commutes</Text>
              
              <View style={styles.recurringChipsRow}>
                {RECURRING_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.recurringChip,
                      recurringType === opt.key && styles.recurringChipActive
                    ]}
                    onPress={() => setRecurringType(opt.key)}
                  >
                    <Text style={[
                      styles.recurringChipText,
                      recurringType === opt.key && styles.recurringChipTextActive
                    ]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Seats Stepper */}
            <View style={styles.stepperContainer}>
              <View>
                <Text style={styles.stepperTitle}>Available Seats</Text>
                <Text style={styles.stepperSub}>Number of empty spots you can offer</Text>
              </View>
              <View style={styles.stepperControl}>
                <TouchableOpacity 
                  style={[styles.stepperBtn, seats <= 1 && styles.stepperBtnDisabled]}
                  onPress={() => seats > 1 && setSeats(seats - 1)}
                >
                  <Feather name="minus" size={18} color={seats <= 1 ? colors.textSecondary : colors.text} />
                </TouchableOpacity>
                <Text style={styles.stepperCount}>{seats}</Text>
                <TouchableOpacity 
                  style={[styles.stepperBtn, seats >= 6 && styles.stepperBtnDisabled]}
                  onPress={() => seats < 6 && setSeats(seats + 1)}
                >
                  <Feather name="plus" size={18} color={seats >= 6 ? colors.textSecondary : colors.text} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Fare & Cost Splitting Section */}
            <View style={styles.fareToggleContainer}>
              <View>
                <Text style={styles.stepperTitle}>Free Ride</Text>
                <Text style={styles.stepperSub}>No fare will be charged to students</Text>
              </View>
              <Switch
                value={isFree}
                onValueChange={(val) => {
                  setIsFree(val);
                  if (val) {
                    setFare('');
                    setSplitFare(false);
                  }
                }}
                trackColor={{ false: colors.border, true: colors.accentLight }}
                thumbColor={isFree ? colors.accent : colors.textSecondary}
              />
            </View>

            {!isFree && (
              <Animated.View entering={FadeInDown} exiting={FadeOutUp}>
                <AnimatedInput
                  label="Total Petrol / Trip Fare (PKR)"
                  value={fare}
                  onChangeText={setFare}
                  keyboardType="numeric"
                  placeholder="e.g. 150"
                  error={fareError}
                />

                <View style={styles.splitToggleContainer}>
                  <View style={{ flex: 1, marginRight: spacing.sm }}>
                    <Text style={styles.splitTitle}>🤝 Split Fare Automatically</Text>
                    <Text style={styles.splitSub}>
                      Evenly divide total petrol PKR {fare || '0'} among you and all joined students.
                    </Text>
                  </View>
                  <Switch
                    value={splitFare}
                    onValueChange={setSplitFare}
                    trackColor={{ false: colors.border, true: colors.primaryLight }}
                    thumbColor={splitFare ? colors.primary : colors.textSecondary}
                  />
                </View>
              </Animated.View>
            )}

            {/* Submit Button */}
            <AnimatedButton
              title={loading ? 'Posting Ride...' : 'Offer Ride 🚗'}
              variant="primary"
              onPress={handleSubmit}
              loading={loading}
              disabled={loading}
              style={styles.submitBtn}
            />
          </GlassCard>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Gender Setup Modal Prompt */}
      <Modal visible={showGenderPrompt} transparent animationType="fade">
        <View style={styles.genderModalBackdrop}>
          <GlassCard style={styles.genderModalCard}>
            <Feather name="shield" size={32} color={colors.accent} style={{ alignSelf: 'center', marginBottom: spacing.sm }} />
            <Text style={styles.genderModalTitle}>Select Your Gender</Text>
            <Text style={styles.genderModalSub}>
              Confirm your gender preference to restrict this ride exclusively to same-gender student passengers.
            </Text>

            <View style={styles.genderOptionsRow}>
              <TouchableOpacity
                style={[styles.genderOptionBtn, selectedGenderForPrompt === 'male' && styles.genderOptionBtnActive]}
                onPress={() => setSelectedGenderForPrompt('male')}
              >
                <Text style={[styles.genderOptionText, selectedGenderForPrompt === 'male' && styles.genderOptionTextActive]}>
                  👨 Male
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.genderOptionBtn, selectedGenderForPrompt === 'female' && styles.genderOptionBtnActive]}
                onPress={() => setSelectedGenderForPrompt('female')}
              >
                <Text style={[styles.genderOptionText, selectedGenderForPrompt === 'female' && styles.genderOptionTextActive]}>
                  👩 Female
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.genderModalActions}>
              <AnimatedButton
                title="Cancel"
                variant="outline"
                onPress={() => {
                  setShowGenderPrompt(false);
                }}
                style={{ flex: 1 }}
              />
              <AnimatedButton
                title={savingGender ? 'Saving...' : 'Confirm'}
                variant="primary"
                loading={savingGender}
                onPress={handleSaveGenderPrompt}
                style={{ flex: 1 }}
              />
            </View>
          </GlassCard>
        </View>
      </Modal>

      {/* Success Animation Overlay */}
      {showSuccessAnim && (
        <View style={styles.successOverlay}>
          <SuccessLottie visible={showSuccessAnim} />
        </View>
      )}

      {/* Location Pickers */}
      <LocationPicker
        visible={showFromPicker}
        onClose={() => setShowFromPicker(false)}
        title="Select Departure Location"
        initialLocation={from}
        onSelectLocation={(loc) => {
          setFrom(loc);
          if (isValidCoordPair(loc?.lat, loc?.lng)) {
            const nextReg = {
              latitude: loc.lat,
              longitude: loc.lng,
              latitudeDelta: 0.015,
              longitudeDelta: 0.015,
            };
            setMapRegion(nextReg);
            mapRef.current?.animateToRegion?.(nextReg, 450);
          }
        }}
      />

      <LocationPicker
        visible={showToPicker}
        onClose={() => setShowToPicker(false)}
        title="Select Destination Location"
        initialLocation={to}
        onSelectLocation={(loc) => {
          setTo(loc);
          if (isValidCoordPair(loc?.lat, loc?.lng)) {
            const nextReg = {
              latitude: loc.lat,
              longitude: loc.lng,
              latitudeDelta: 0.015,
              longitudeDelta: 0.015,
            };
            setMapRegion(nextReg);
            mapRef.current?.animateToRegion?.(nextReg, 450);
          }
        }}
      />

      {/* Date Picker Modal */}
      <DateTimePickerModal
        visible={showDatePicker}
        mode="date"
        currentValue={date}
        onClose={() => setShowDatePicker(false)}
        onConfirm={(val) => {
          setDate(val);
          setDateError('');
        }}
      />

      {/* Time Picker Modal */}
      <DateTimePickerModal
        visible={showTimePicker}
        mode="time"
        currentValue={time}
        onClose={() => setShowTimePicker(false)}
        onConfirm={(val) => {
          setTime(val);
          setTimeError('');
        }}
      />

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  scrollContainer: { padding: spacing.xl },
  frequentSection: { marginBottom: spacing.md },
  frequentHeader: { ...typography.caption, color: colors.textSecondary, fontWeight: '700', marginBottom: 4 },
  frequentChip: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 12, borderRadius: radii.full, backgroundColor: 'rgba(99, 102, 241, 0.15)', borderWidth: 1, borderColor: 'rgba(99, 102, 241, 0.3)' },
  frequentChipText: { ...typography.caption, color: colors.primary, fontWeight: '700', maxWidth: 160 },
  formCard: { borderRadius: 16, padding: spacing.base, gap: spacing.sm, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  routeMapCard: { height: 220, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#E2E8F0', marginVertical: spacing.xs, position: 'relative' },
  selector: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 14, paddingVertical: 12, paddingHorizontal: spacing.base, marginBottom: spacing.xs, backgroundColor: '#F8FAFC' },
  selectorLabel: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 2, includeFontPadding: false, color: colors.textSecondary, marginBottom: 4, fontWeight: '600' },
  selectorValue: { ...typography.bodyLarge, lineHeight: 22, paddingVertical: 2, includeFontPadding: false, color: colors.text, fontWeight: '700', flex: 1 },
  errorText: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.danger, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', marginVertical: spacing.xs },
  pickerSelectorBox: { flex: 1, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 14, paddingVertical: 12, paddingHorizontal: spacing.base, minHeight: 72, backgroundColor: '#F8FAFC', justifyContent: 'center' },
  pickerSelectorBoxError: { borderColor: colors.danger },
  pickerSelectorLabel: { ...typography.caption, lineHeight: 16, paddingVertical: 2, includeFontPadding: false, color: colors.textSecondary, fontWeight: '700', textTransform: 'uppercase' },
  pickerSelectorValue: { ...typography.body, lineHeight: 20, paddingVertical: 2, includeFontPadding: false, color: colors.text, fontWeight: '700', flex: 1 },
  optionSection: { paddingVertical: spacing.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E2E8F0', marginVertical: spacing.xs },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  sectionTitle: { ...typography.bodyLarge, lineHeight: 22, paddingVertical: 2, includeFontPadding: false, fontWeight: '700', color: colors.text },
  sectionSub: { ...typography.caption, lineHeight: 17, includeFontPadding: false, color: colors.textSecondary, marginBottom: spacing.sm },
  recurringChipsRow: { flexDirection: 'row', gap: spacing.xs },
  recurringChip: { flex: 1, paddingVertical: 10, borderRadius: radii.md, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#F8FAFC', alignItems: 'center' },
  recurringChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  recurringChipText: { ...typography.caption, lineHeight: 16, paddingVertical: 1, includeFontPadding: false, color: colors.textSecondary, fontWeight: '600' },
  recurringChipTextActive: { color: '#FFF', fontWeight: '700' },
  stepperContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.base, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  stepperTitle: { ...typography.bodyLarge, lineHeight: 22, paddingVertical: 2, includeFontPadding: false, color: colors.text, fontWeight: '700' },
  stepperSub: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.textSecondary },
  stepperControl: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  stepperBtn: { width: 40, height: 40, borderRadius: radii.sm, borderWidth: 1, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' },
  stepperBtnDisabled: { opacity: 0.35 },
  stepperCount: { ...typography.h3, lineHeight: 26, includeFontPadding: false, fontWeight: '800', color: colors.text, minWidth: 24, textAlign: 'center' },
  fareToggleContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.base },
  splitToggleContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.base, borderRadius: radii.md, backgroundColor: 'rgba(99, 102, 241, 0.1)', borderWidth: 1, borderColor: 'rgba(99, 102, 241, 0.25)', marginTop: spacing.xs, marginBottom: spacing.sm },
  splitTitle: { ...typography.bodySmall, fontWeight: '700', color: colors.text },
  splitSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  subFieldLabel: { ...typography.caption, color: colors.textSecondary, fontWeight: '700', marginTop: spacing.xs, marginBottom: 4, textTransform: 'uppercase' },
  colorPaletteRow: { gap: spacing.xs, paddingVertical: 4, marginBottom: spacing.xs },
  colorChip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: radii.full, backgroundColor: 'rgba(241, 245, 249, 0.9)', borderWidth: 1, borderColor: colors.border },
  colorChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  colorChipText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  colorChipTextActive: { color: '#FFF', fontWeight: '700' },
  hintText: { fontSize: 11, color: colors.textTertiary, marginTop: -4, marginBottom: spacing.xs },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.xs },
  toggleTitle: { ...typography.bodySmall, fontWeight: '700', color: colors.text },
  toggleSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  genderModalBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.75)', justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  genderModalCard: { width: '100%', maxWidth: 360, padding: spacing.xl, borderRadius: radii.xl, backgroundColor: 'rgba(15, 23, 42, 0.96)', borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.15)' },
  genderModalTitle: { ...typography.h2, color: '#FFFFFF', textAlign: 'center', marginBottom: spacing.xs },
  genderModalSub: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.lg },
  genderOptionsRow: { flexDirection: 'row', gap: spacing.base, marginBottom: spacing.xl },
  genderOptionBtn: { flex: 1, paddingVertical: spacing.md, borderRadius: radii.md, backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.15)', alignItems: 'center' },
  genderOptionBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  genderOptionText: { ...typography.body, fontWeight: '700', color: '#FFFFFF' },
  genderOptionTextActive: { color: '#FFFFFF' },
  genderModalActions: { flexDirection: 'row', gap: spacing.sm },
  submitBtn: { marginTop: spacing.md },
  successOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15, 23, 42, 0.95)', justifyContent: 'center', alignItems: 'center', zIndex: 9999 }
});
