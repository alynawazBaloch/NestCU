import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  TouchableOpacity,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import AnimatedInput from '../../components/animated/AnimatedInput';
import AnimatedButton from '../../components/animated/AnimatedButton';
import LocationPicker from '../../components/maps/LocationPicker';
import NestCUMap from '../../components/common/NestCUMap';
import Toast from '../../components/animated/Toast';
import api from '../../utils/api';
import { CAMPUS_DEFAULT_COORDS } from '../../utils/locationHelper';
import { pickImagesFromLibrarySafely, takePhotoWithCameraSafely } from '../../utils/mediaPickerHelper';

const CUI_COORDS = { lat: CAMPUS_DEFAULT_COORDS.lat, lng: CAMPUS_DEFAULT_COORDS.lng };

const calculateDistKm = (lat, lng) => {
  if (!lat || !lng) return 1.0;
  const R = 6371;
  const dLat = (lat - CUI_COORDS.lat) * (Math.PI / 180);
  const dLon = (lng - CUI_COORDS.lng) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(CUI_COORDS.lat * (Math.PI / 180)) *
      Math.cos(lat * (Math.PI / 180)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((R * c).toFixed(1));
};

const ALL_AMENITIES = [
  'WiFi', 
  'Mess / Food', 
  'Air Conditioning (AC)', 
  'Backup Generator', 
  'UPS Inverter', 
  'Laundry Service', 
  'Attached Bath', 
  'Security Guard', 
  'Study Room', 
  'Car/Bike Parking'
];

export default function AddHostelListingScreen({ route, navigation }) {
  const toastRef = useRef(null);
  const params = route?.params || {};
  const editHostel = params.editHostel || null;

  const [step, setStep] = useState(1); // 1: Info & Location, 2: Amenities & Photos, 3: Description & Submit
  const [showLocationPicker, setShowLocationPicker] = useState(false);

  // Form states
  const [name, setName] = useState(editHostel?.name || '');
  const [address, setAddress] = useState(editHostel?.address || '');
  const [distance, setDistance] = useState(editHostel?.distanceFromCUI ? String(editHostel.distanceFromCUI) : '1.2');
  const [price, setPrice] = useState(editHostel?.pricePerMonth ? String(editHostel.pricePerMonth) : '');
  const [genderPolicy, setGenderPolicy] = useState(editHostel?.genderPolicy ? editHostel.genderPolicy.charAt(0).toUpperCase() + editHostel.genderPolicy.slice(1) : 'Male');
  const [amenities, setAmenities] = useState(Array.isArray(editHostel?.amenities) ? editHostel.amenities : ['WiFi', 'Mess / Food']);
  const [description, setDescription] = useState(editHostel?.description || '');
  const [contact, setContact] = useState(editHostel?.contactNumber || '');
  const [coordinates, setCoordinates] = useState(editHostel?.coordinates || { lat: CUI_COORDS.lat, lng: CUI_COORDS.lng });
  const [photos, setPhotos] = useState(Array.isArray(editHostel?.photos) ? editHostel.photos : []);
  const [isCameraUploaded, setIsCameraUploaded] = useState(Boolean(editHostel?.isCameraUploaded));

  const [loading, setLoading] = useState(false);

  // Errors
  const [nameErr, setNameErr] = useState('');
  const [addrErr, setAddrErr] = useState('');
  const [distErr, setDistErr] = useState('');
  const [priceErr, setPriceErr] = useState('');
  const [descErr, setDescErr] = useState('');

  // Auto update distance when coordinates change
  const handleLocationSelect = (loc) => {
    if (loc && loc.lat && loc.lng) {
      setCoordinates({ lat: loc.lat, lng: loc.lng });
      const computed = calculateDistKm(loc.lat, loc.lng);
      setDistance(String(computed));
      if (loc.address && !address) {
        setAddress(loc.address);
      }
    }
  };

  const toggleAmenity = (name) => {
    if (amenities.includes(name)) {
      setAmenities(amenities.filter(a => a !== name));
    } else {
      setAmenities([...amenities, name]);
    }
  };

  const handlePickFromGallery = async () => {
    const remaining = Math.max(1, 6 - photos.length);
    const res = await pickImagesFromLibrarySafely({
      allowsMultipleSelection: true,
      selectionLimit: remaining,
    });
    if (!res.granted && res.error) {
      toastRef.current?.show(res.error, 'error');
      return;
    }
    if (!res.canceled && res.assets.length > 0) {
      const newUris = res.assets.map((a) => a.uri).filter(Boolean);
      setPhotos((prev) => [...prev, ...newUris].slice(0, 6));
    } else if (res.error) {
      toastRef.current?.show(res.error, 'error');
    }
  };

  const handleTakePhotoWithCamera = async () => {
    const res = await takePhotoWithCameraSafely({
      allowsEditing: true,
      aspect: [4, 3],
    });
    if (!res.granted && res.error) {
      toastRef.current?.show(res.error, 'error');
      return;
    }
    if (!res.canceled && res.assets.length > 0 && res.assets[0]?.uri) {
      setPhotos((prev) => [...prev, res.assets[0].uri].slice(0, 6));
      setIsCameraUploaded(true);
      toastRef.current?.show('📷 In-app camera photo added (Verified badge active)', 'success');
    } else if (res.error) {
      toastRef.current?.show(res.error, 'error');
    }
  };

  const handleRemovePhoto = (index) => {
    setPhotos(photos.filter((_, i) => i !== index));
  };

  const calculateProgress = () => {
    let score = 0;
    if (name.trim()) score += 15;
    if (address.trim()) score += 10;
    if (price.trim()) score += 10;
    if (distance.trim()) score += 5;
    if (amenities.length > 0) score += 20;
    if (photos.length > 0) score += 15;
    if (description.length >= 25) score += 20;
    if (contact.trim()) score += 5;
    return Math.min(score, 100);
  };

  const validateStep1 = () => {
    let valid = true;
    setNameErr('');
    setAddrErr('');
    setDistErr('');
    setPriceErr('');

    if (!name.trim()) { setNameErr('Hostel name is required'); valid = false; }
    if (!address.trim()) { setAddrErr('Address is required'); valid = false; }
    
    if (!distance.trim()) { setDistErr('Distance is required'); valid = false; }
    else if (parseFloat(distance) < 0) { setDistErr('Distance cannot be negative'); valid = false; }

    if (!price.trim()) { setPriceErr('Monthly rent is required'); valid = false; }
    else if (parseFloat(price) < 0) { setPriceErr('Price cannot be negative'); valid = false; }

    return valid;
  };

  const validateStep2 = () => {
    if (amenities.length === 0) {
      toastRef.current?.show('Select at least 1 amenity', 'error');
      return false;
    }
    return true;
  };

  const validateStep3 = () => {
    setDescErr('');
    if (!description.trim() || description.trim().length < 20) {
      setDescErr('Please provide a detailed description (min 20 characters)');
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) setStep(2);
    else if (step === 2 && validateStep2()) setStep(3);
  };

  const handlePrev = () => {
    if (step > 1) setStep(step - 1);
  };

  const handleSubmit = async () => {
    if (!validateStep3()) return;
    setLoading(true);

    try {
      const localPhotos = photos.filter((uri) => typeof uri === 'string' && /^(file:|content:|ph:)/i.test(uri));
      const remotePhotos = photos.filter((uri) => typeof uri === 'string' && !/^(file:|content:|ph:)/i.test(uri));

      if (editHostel?._id) {
        const payload = {
          name: name.trim(),
          address: address.trim(),
          distanceFromCUI: parseFloat(distance),
          pricePerMonth: parseFloat(price),
          genderPolicy: genderPolicy.toLowerCase(),
          amenities,
          description: description.trim(),
          contactNumber: contact.trim(),
          coordinates,
          photos: photos.length > 0 ? photos : ['https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=800'],
          isCameraUploaded
        };
        await api.put(`/hostels/${editHostel._id}`, payload);
        toastRef.current?.show('Listing updated and submitted for review!', 'success');
      } else if (localPhotos.length > 0) {
        const formData = new FormData();
        formData.append('name', name.trim());
        formData.append('address', address.trim());
        formData.append('distanceFromCUI', String(parseFloat(distance)));
        formData.append('pricePerMonth', String(parseFloat(price)));
        formData.append('genderPolicy', genderPolicy.toLowerCase());
        formData.append('amenities', amenities.join(','));
        formData.append('description', description.trim());
        formData.append('contactNumber', contact.trim());
        formData.append('coordinates', JSON.stringify(coordinates));
        formData.append('isCameraUploaded', String(isCameraUploaded));
        remotePhotos.forEach((url) => formData.append('photos', url));
        localPhotos.forEach((uri, idx) => {
          formData.append('photos', {
            uri,
            name: `hostel_${Date.now()}_${idx}.jpg`,
            type: 'image/jpeg',
          });
        });
        await api.post('/hostels', formData, { timeout: 60000 });
        toastRef.current?.show('Hostel listing published!', 'success');
      } else {
        const payload = {
          name: name.trim(),
          address: address.trim(),
          distanceFromCUI: parseFloat(distance),
          pricePerMonth: parseFloat(price),
          genderPolicy: genderPolicy.toLowerCase(),
          amenities,
          description: description.trim(),
          contactNumber: contact.trim(),
          coordinates,
          photos: remotePhotos.length > 0 ? remotePhotos : ['https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=800'],
          isCameraUploaded
        };
        await api.post('/hostels', payload);
        toastRef.current?.show('Hostel listing published!', 'success');
      }

      setLoading(false);

      setTimeout(() => {
        if (editHostel?._id) {
          navigation.replace('MyHostelListings');
        } else if (navigation.canGoBack()) {
          navigation.goBack();
        } else {
          navigation.replace('HostelList');
        }
      }, 1200);
    } catch (err) {
      setLoading(false);
      const msg = err.response?.data?.error || 'Failed to submit listing';
      toastRef.current?.show(msg, 'error');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {/* Top Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={handlePrev} disabled={step === 1} style={step === 1 && { opacity: 0.3 }}>
            <Feather name="chevron-left" size={24} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.headerTitleContainer}>
            <Text style={styles.headerTitle}>{editHostel ? 'Edit & Resubmit Hostel' : 'List a Student Hostel'}</Text>
            <Text style={styles.headerStepSub}>Step {step} of 3 · {calculateProgress()}% complete</Text>
          </View>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Feather name="x" size={20} color={colors.text} />
          </TouchableOpacity>
        </View>

        {/* Dynamic Animated Progress Bar */}
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: `${calculateProgress()}%` }]} />
        </View>

        <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
          {/* STEP 1: Basic Information & Map Coordinates */}
          {step === 1 && (
            <Animated.View entering={FadeInDown} style={styles.formCard}>
              <Text style={styles.stepTitle}>Basic Details & Location</Text>
              <Text style={styles.stepDesc}>Provide the name, gender policy, rent, and pinpoint location.</Text>

              <AnimatedInput 
                label="Hostel Name" 
                value={name} 
                onChangeText={setName} 
                placeholder="e.g. Al-Rehman Student Hostel"
                error={nameErr} 
              />
              
              <Text style={styles.sectionLabel}>Gender Policy</Text>
              <View style={styles.genderRow}>
                {['Male', 'Female', 'Mixed'].map((policy) => (
                  <TouchableOpacity
                    key={policy}
                    style={[styles.genderBtn, genderPolicy === policy && styles.genderBtnActive]}
                    onPress={() => setGenderPolicy(policy)}
                  >
                    <Text style={[styles.genderBtnText, genderPolicy === policy && styles.genderBtnTextActive]}>
                      {policy === 'Male' ? '👨 Male' : policy === 'Female' ? '👩 Female' : '🏢 Mixed'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <AnimatedInput 
                label="Address / Area" 
                value={address} 
                onChangeText={setAddress} 
                placeholder="e.g. Near Gate #2, University Road, Wah Cantt"
                error={addrErr} 
              />

              {/* Pinpoint Location Picker Component */}
              <Text style={styles.sectionLabel}>Pinpoint Location on Map</Text>
              <Text style={styles.mapHintText}>Pick hostel location to automatically calculate exact distance to CUI campus.</Text>
              <TouchableOpacity
                style={styles.photoActionBtn}
                onPress={() => setShowLocationPicker(true)}
                activeOpacity={0.8}
              >
                <Feather name="map-pin" size={16} color={colors.primary} />
                <Text style={[styles.photoActionText, { color: colors.primary }]} numberOfLines={1}>
                  {coordinates?.lat && coordinates?.lng
                    ? `Pinpointed (${Number(coordinates.lat).toFixed(4)}, ${Number(coordinates.lng).toFixed(4)}) — Tap to change`
                    : 'Tap to pinpoint hostel on Attock map'}
                </Text>
              </TouchableOpacity>
              <View style={{ height: 190, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#E2E8F0', marginBottom: spacing.sm }}>
                <NestCUMap
                  center={{
                    latitude: coordinates?.lat || CUI_COORDS.lat,
                    longitude: coordinates?.lng || CUI_COORDS.lng,
                  }}
                  zoom={15}
                  height={190}
                  interactive={true}
                  markers={[
                    {
                      id: 'hostel-pin',
                      latitude: coordinates?.lat || CUI_COORDS.lat,
                      longitude: coordinates?.lng || CUI_COORDS.lng,
                      title: name || 'Hostel Location',
                      color: colors.primary,
                      label: 'Hostel',
                    },
                  ]}
                  onLocationSelect={({ latitude, longitude }) => {
                    handleLocationSelect({ lat: latitude, lng: longitude });
                  }}
                />
              </View>
              <LocationPicker
                visible={showLocationPicker}
                onClose={() => setShowLocationPicker(false)}
                title="Select Hostel Location"
                initialLocation={{ address, lat: coordinates?.lat, lng: coordinates?.lng }}
                onSelectLocation={handleLocationSelect}
              />

              <View style={styles.rowTwoInputs}>
                <View style={{ flex: 1, marginRight: spacing.xs }}>
                  <AnimatedInput 
                    label="Distance from CUI (km)" 
                    value={distance} 
                    onChangeText={setDistance} 
                    keyboardType="numeric" 
                    placeholder="e.g. 1.2"
                    error={distErr} 
                  />
                </View>
                <View style={{ flex: 1, marginLeft: spacing.xs }}>
                  <AnimatedInput 
                    label="Monthly Rent (PKR)" 
                    value={price} 
                    onChangeText={setPrice} 
                    keyboardType="numeric" 
                    placeholder="e.g. 12000"
                    error={priceErr} 
                  />
                </View>
              </View>

              <AnimatedButton
                title="Next: Amenities & Photos →"
                variant="primary"
                onPress={handleNext}
                style={{ marginTop: spacing.md }}
              />
            </Animated.View>
          )}

          {/* STEP 2: Amenities & Photo Upload */}
          {step === 2 && (
            <Animated.View entering={FadeInDown} style={styles.formCard}>
              <Text style={styles.stepTitle}>Amenities & Photos</Text>
              <Text style={styles.stepDesc}>Select all available amenities and upload room/facility photos.</Text>

              <Text style={styles.sectionLabel}>Facilities Included</Text>
              <View style={styles.amenitiesSelectorGrid}>
                {ALL_AMENITIES.map((a) => {
                  const isChecked = amenities.includes(a);
                  return (
                    <TouchableOpacity
                      key={a}
                      style={[styles.amenityBox, isChecked && styles.amenityBoxActive]}
                      onPress={() => toggleAmenity(a)}
                    >
                      <Feather 
                        name={isChecked ? "check-circle" : "circle"} 
                        size={15} 
                        color={isChecked ? colors.primary : colors.textTertiary} 
                      />
                      <Text style={[styles.amenityBoxText, isChecked && styles.amenityBoxTextActive]}>
                        {a}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.sectionLabel}>Hostel Photos ({photos.length}/6)</Text>
              <Text style={styles.mapHintText}>
                Take photos with the in-app camera to earn the <Text style={{ color: colors.accent, fontWeight: '700' }}>📷 Recent Photos</Text> trust badge!
              </Text>

              <View style={styles.photoActionsRow}>
                <TouchableOpacity style={styles.photoActionBtn} onPress={handleTakePhotoWithCamera}>
                  <Feather name="camera" size={16} color={colors.accent} />
                  <Text style={[styles.photoActionText, { color: colors.accent }]}>In-App Camera</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.photoActionBtn} onPress={handlePickFromGallery}>
                  <Feather name="image" size={16} color={colors.primary} />
                  <Text style={[styles.photoActionText, { color: colors.primary }]}>Gallery</Text>
                </TouchableOpacity>
              </View>

              {/* Photo Thumbnails */}
              <View style={styles.thumbnailsGrid}>
                {photos.map((uri, idx) => (
                  <View key={idx} style={styles.thumbnailWrapper}>
                    <Image source={{ uri }} style={styles.thumbImg} />
                    <TouchableOpacity style={styles.removePhotoBtn} onPress={() => handleRemovePhoto(idx)}>
                      <Feather name="x" size={12} color="#FFFFFF" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

              <View style={styles.stepNavigationRow}>
                <AnimatedButton
                  title="← Back"
                  variant="outline"
                  onPress={handlePrev}
                  style={{ flex: 1, marginRight: spacing.xs }}
                />
                <AnimatedButton
                  title="Next: Description →"
                  variant="primary"
                  onPress={handleNext}
                  style={{ flex: 1, marginLeft: spacing.xs }}
                />
              </View>
            </Animated.View>
          )}

          {/* STEP 3: Description & Contact Information */}
          {step === 3 && (
            <Animated.View entering={FadeInDown} style={styles.formCard}>
              <Text style={styles.stepTitle}>Description & Contact</Text>
              <Text style={styles.stepDesc}>Provide details on room types, mess menu, electricity rules, etc.</Text>

              <AnimatedInput
                label="Detailed Description"
                value={description}
                onChangeText={setDescription}
                placeholder="Include room capacity (single/double/triple), mess timings, generator backup hours, security deposit rules, etc."
                multiline
                numberOfLines={5}
                error={descErr}
              />

              <AnimatedInput
                label="WhatsApp / Contact Number"
                value={contact}
                onChangeText={setContact}
                placeholder="e.g. 0300-1234567"
                keyboardType="phone-pad"
              />

              <View style={styles.reviewSummaryBox}>
                <Text style={styles.summaryTitle}>Listing Summary</Text>
                <Text style={styles.summaryItem}>🏠 <Text style={{ fontWeight: '700' }}>{name || 'Hostel'}</Text> ({genderPolicy})</Text>
                <Text style={styles.summaryItem}>📍 {address || 'Wah Cantt'} ({distance || '1'} km from CUI)</Text>
                <Text style={styles.summaryItem}>💰 PKR {price || '0'}/mo · {amenities.length} amenities</Text>
                {isCameraUploaded && (
                  <Text style={styles.summaryItem}>📷 Camera Verified Badge: <Text style={{ color: colors.accent, fontWeight: '700' }}>Active</Text></Text>
                )}
              </View>

              <View style={styles.stepNavigationRow}>
                <AnimatedButton
                  title="← Back"
                  variant="outline"
                  onPress={handlePrev}
                  style={{ flex: 1, marginRight: spacing.xs }}
                />
                <AnimatedButton
                  title={loading ? 'Submitting...' : editHostel ? 'Update & Resubmit' : 'Publish Listing 🚀'}
                  variant="primary"
                  onPress={handleSubmit}
                  loading={loading}
                  disabled={loading}
                  style={{ flex: 1, marginLeft: spacing.xs }}
                />
              </View>
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  headerTitleContainer: { flex: 1, marginHorizontal: spacing.sm },
  headerTitle: { ...typography.bodyLarge, lineHeight: 22, includeFontPadding: false, fontWeight: '700', color: colors.text },
  headerStepSub: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.textSecondary },
  progressBarBg: { height: 4, width: '100%', backgroundColor: '#E2E8F0' },
  progressBarFill: { height: '100%', backgroundColor: colors.primary },
  scrollContainer: { padding: spacing.base, paddingBottom: 40 },
  formCard: { 
    backgroundColor: '#FFFFFF', 
    borderRadius: 16, 
    padding: spacing.base, 
    borderWidth: 1, 
    borderColor: '#E2E8F0', 
    ...shadows.card 
  },
  stepTitle: { ...typography.h3, lineHeight: 26, paddingVertical: 2, includeFontPadding: false, color: colors.text, fontWeight: '700' },
  stepDesc: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 2, includeFontPadding: false, color: colors.textSecondary, marginBottom: spacing.base, marginTop: 2 },
  sectionLabel: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 2, includeFontPadding: false, fontWeight: '700', color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
  mapHintText: { ...typography.caption, lineHeight: 16, paddingVertical: 1, includeFontPadding: false, color: colors.textSecondary, marginBottom: spacing.sm },
  genderRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.base },
  genderBtn: { 
    flex: 1, 
    paddingVertical: spacing.sm, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: '#CBD5E1', 
    alignItems: 'center', 
    backgroundColor: '#F8FAFC' 
  },
  genderBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  genderBtnText: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 1, includeFontPadding: false, color: colors.text, fontWeight: '600' },
  genderBtnTextActive: { color: '#FFFFFF', fontWeight: '700' },
  rowTwoInputs: { flexDirection: 'row', marginTop: spacing.xs },
  amenitiesSelectorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.base },
  amenityBox: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  amenityBoxActive: { borderColor: colors.primary, backgroundColor: 'rgba(37, 99, 235, 0.08)' },
  amenityBoxText: { ...typography.caption, lineHeight: 16, paddingVertical: 1, includeFontPadding: false, color: colors.text, flex: 1 },
  amenityBoxTextActive: { color: colors.primary, fontWeight: '700' },
  photoActionsRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.base },
  photoActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: spacing.sm,
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    marginBottom: spacing.xs,
  },
  photoActionText: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 2, includeFontPadding: false, fontWeight: '700' },
  thumbnailsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.base },
  thumbnailWrapper: { width: 90, height: 90, borderRadius: radii.md, overflow: 'hidden', position: 'relative' },
  thumbImg: { width: '100%', height: '100%' },
  removePhotoBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: radii.full,
    padding: 3,
  },
  reviewSummaryBox: {
    backgroundColor: 'rgba(99, 102, 241, 0.06)',
    padding: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.2)',
    marginVertical: spacing.base,
    gap: 4,
  },
  summaryTitle: { ...typography.bodySmall, fontWeight: '700', color: colors.primary, marginBottom: 2 },
  summaryItem: { ...typography.caption, color: colors.text },
  stepNavigationRow: { flexDirection: 'row', marginTop: spacing.md }
});
