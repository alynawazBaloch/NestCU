import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  TouchableOpacity,
  TextInput,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import AnimatedInput from '../../components/animated/AnimatedInput';
import AnimatedButton from '../../components/animated/AnimatedButton';
import SuccessLottie from '../../components/animated/SuccessLottie';
import Toast from '../../components/animated/Toast';
import BottomSheet from '../../components/animated/BottomSheet';
import api from '../../utils/api';
import { pickImageFromGallery, appendAssetToFormData, isLocalImageAsset } from '../../utils/imagePicker';
import { invalidateCache } from '../../utils/queryCache';

export default function ListTechItemScreen({ navigation }) {
  const toastRef = useRef(null);
  const categorySheetRef = useRef(null);
  const brandSheetRef = useRef(null);
  const accessoryTypeSheetRef = useRef(null);

  // Common Core Fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState(''); // Laptop, Calculator, Tablet, Accessory, Other
  const [condition, setCondition] = useState('Good'); // Excellent, Good, Fair
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');

  // Structured Specs
  const [brand, setBrand] = useState('');
  const [processor, setProcessor] = useState('');
  const [ram, setRam] = useState('');
  const [storage, setStorage] = useState('');
  const [screenSize, setScreenSize] = useState('');
  const [batteryHealth, setBatteryHealth] = useState('');
  const [yearOfPurchase, setYearOfPurchase] = useState('');
  const [model, setModel] = useState('');
  const [hasStylus, setHasStylus] = useState(false);
  const [accessoryType, setAccessoryType] = useState('');
  const [compatibleWith, setCompatibleWith] = useState('');

  // Warranty & Receipt
  const [hasReceipt, setHasReceipt] = useState(false);
  const [hasWarranty, setHasWarranty] = useState(false);
  const [warrantyUntil, setWarrantyUntil] = useState('');

  // Working Condition Verification Checklist
  const [checklist, setChecklist] = useState({
    bootsProperly: false,
    batteryHoldsCharge: false,
    screenHealthy: false,
    keyboardFunctional: false,
    portsWorking: false
  });

  // Bundle Listing
  const [isBundle, setIsBundle] = useState(false);
  const [bundleInput, setBundleInput] = useState('');
  const [bundleItems, setBundleItems] = useState([]);

  // Photos
  const [photos, setPhotos] = useState([]);

  const [loading, setLoading] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);

  // Error States
  const [nameErr, setNameErr] = useState('');
  const [catErr, setCatErr] = useState('');
  const [priceErr, setPriceErr] = useState('');
  const [ramErr, setRamErr] = useState('');

  const categories = ['Laptop', 'Calculator', 'Tablet', 'Accessory', 'Other'];
  const brandsList = {
    Laptop: ['Apple', 'Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'MSI', 'Other'],
    Calculator: ['Casio', 'Texas Instruments', 'Sharp', 'Citizen', 'Other'],
    Tablet: ['Apple iPad', 'Samsung Galaxy Tab', 'Lenovo', 'Microsoft Surface', 'Xiaomi', 'Other'],
    Accessory: ['Logitech', 'Razer', 'Anker', 'Baseus', 'Apple', 'Dell', 'Other'],
    Other: ['Other']
  };
  const accessoryTypes = ['Charger', 'Case/Cover', 'Mouse', 'Keyboard', 'Headphone/Earphones', 'Hub/Adapter', 'Cooling Pad', 'Bag/Sleeve', 'Other'];

  const toggleChecklistItem = (key) => {
    setChecklist(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const addBundleItem = () => {
    if (!bundleInput.trim()) return;
    setBundleItems(prev => [...prev, bundleInput.trim()]);
    setBundleInput('');
  };

  const removeBundleItem = (idx) => {
    setBundleItems(prev => prev.filter((_, i) => i !== idx));
  };

  const handlePickPhotos = async () => {
    const remaining = Math.max(0, 5 - photos.length);
    if (remaining === 0) {
      toastRef.current?.show('Maximum 5 photos allowed', 'warning');
      return;
    }
    const assets = await pickImageFromGallery({ allowsMultiple: true, maxCount: remaining });
    if (assets && assets.length > 0) {
      setPhotos(prev => [...prev, ...assets].slice(0, 5));
    }
  };

  const removePhoto = (idx) => {
    setPhotos(prev => prev.filter((_, i) => i !== idx));
  };

  const validate = () => {
    let valid = true;
    setNameErr('');
    setCatErr('');
    setPriceErr('');
    setRamErr('');

    if (!name.trim()) { setNameErr('Item name is required'); valid = false; }
    if (!category) { setCatErr('Category is required'); valid = false; }

    const numPrice = parseFloat(price);
    if (!price || isNaN(numPrice)) { 
      setPriceErr('Price is required'); 
      valid = false; 
    } else if (numPrice <= 0) { 
      setPriceErr('Price must be greater than 0'); 
      valid = false; 
    }

    if (ram) {
      const numRam = parseInt(ram);
      if (isNaN(numRam) || numRam <= 0 || numRam > 256) {
        setRamErr('RAM must be between 1 and 256 GB');
        valid = false;
      }
    }

    return valid;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);

    const specsPayload = {};
    if (brand) specsPayload.brand = brand;
    if (processor) specsPayload.processor = processor.trim();
    if (ram) specsPayload.ram = parseInt(ram);
    if (storage) specsPayload.storage = storage.trim();
    if (screenSize) specsPayload.screenSize = screenSize.trim();
    if (batteryHealth) specsPayload.batteryHealth = parseInt(batteryHealth);
    if (yearOfPurchase) specsPayload.yearOfPurchase = parseInt(yearOfPurchase);
    if (model) specsPayload.model = model.trim();
    if (category === 'Tablet') specsPayload.hasStylus = hasStylus;
    if (accessoryType) specsPayload.accessoryType = accessoryType;
    if (compatibleWith) specsPayload.compatibleWith = compatibleWith.trim();

    try {
      const localPhotos = photos.filter(isLocalImageAsset);
      const remotePhotos = photos.filter((p) => typeof p === 'string' && /^https?:\/\//i.test(p));

      if (localPhotos.length > 0) {
        const formData = new FormData();
        formData.append('name', name.trim());
        formData.append('category', category);
        formData.append('condition', condition);
        formData.append('price', String(parseFloat(price)));
        formData.append('description', description.trim());
        formData.append('specs', JSON.stringify(specsPayload));
        formData.append('hasReceipt', String(hasReceipt));
        formData.append('hasWarranty', String(hasWarranty));
        if (hasWarranty && warrantyUntil.trim()) {
          formData.append('warrantyUntil', warrantyUntil.trim());
        }
        formData.append('workingConditionChecklist', JSON.stringify(checklist));
        formData.append('isBundle', String(isBundle));
        formData.append('bundleItems', JSON.stringify(isBundle ? bundleItems : []));
        if (remotePhotos.length > 0) {
          formData.append('photos', JSON.stringify(remotePhotos));
        }
        for (let idx = 0; idx < localPhotos.length; idx++) {
          await appendAssetToFormData(formData, 'photos', localPhotos[idx], 'tech', idx);
        }
        await api.post('/tech', formData, { timeout: 60000 });
      } else {
        await api.post('/tech', {
          name: name.trim(),
          category,
          condition,
          price: parseFloat(price),
          description: description.trim(),
          photos: remotePhotos,
          specs: specsPayload,
          hasReceipt,
          hasWarranty,
          warrantyUntil: hasWarranty ? warrantyUntil.trim() : '',
          workingConditionChecklist: checklist,
          isBundle,
          bundleItems: isBundle ? bundleItems : []
        });
      }

      invalidateCache('tech');
      invalidateCache('home');
      invalidateCache('explore');

      setShowSuccessAnim(true);

      setTimeout(() => {
        toastRef.current?.show('Tech item listed successfully!', 'success');
        setTimeout(() => {
          navigation.replace('MyTechListings');
        }, 1200);
      }, 1000);
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to list tech item';
      toastRef.current?.show(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const isFormFilled = name.trim() && category && price;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Resell Tech Item</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
          {/* Main Info Card */}
          <View style={styles.formCard}>
            <Text style={styles.cardHeaderTitle}>Basic Information</Text>

            <AnimatedInput 
              label="Item Title *" 
              value={name} 
              onChangeText={setName} 
              error={nameErr}
              placeholder="e.g. Dell XPS 13 Core i7 16GB RAM"
            />

            {/* Category Dropdown */}
            <TouchableOpacity style={styles.selector} onPress={() => categorySheetRef.current?.show()}>
              <Text style={styles.selectorLabel}>Category *</Text>
              <View style={styles.selectorRow}>
                <Text style={[styles.selectorValue, !category && { color: colors.textTertiary }]}>
                  {category || 'Select device category'}
                </Text>
                <Feather name="chevron-down" size={18} color={colors.textSecondary} />
              </View>
              {catErr ? <Text style={styles.errorText}>{catErr}</Text> : null}
            </TouchableOpacity>

            {/* Condition Selection */}
            <Text style={styles.sectionLabel}>Physical Condition *</Text>
            <View style={styles.radioRow}>
              {['Excellent', 'Good', 'Fair'].map(cond => (
                <TouchableOpacity 
                  key={cond} 
                  style={[styles.radioCard, condition === cond && styles.radioCardActive]}
                  onPress={() => setCondition(cond)}
                >
                  <Text style={[styles.radioText, condition === cond && styles.radioTextActive]}>{cond}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <AnimatedInput 
              label="Asking Price (PKR) *" 
              value={price} 
              onChangeText={setPrice} 
              keyboardType="numeric" 
              error={priceErr}
              placeholder="e.g. 65000"
            />

            {/* Device Gallery Photos */}
            <Text style={styles.sectionLabel}>Photos (Up to 5)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoList}>
              {photos.map((p, idx) => (
                <View key={idx} style={styles.photoThumb}>
                  <Image source={{ uri: typeof p === 'string' ? p : p.uri }} style={styles.thumbImg} />
                  <TouchableOpacity style={styles.removePhotoBtn} onPress={() => removePhoto(idx)}>
                    <Feather name="x" size={12} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              ))}
              {photos.length < 5 && (
                <TouchableOpacity style={styles.addPhotoBox} onPress={handlePickPhotos}>
                  <Feather name="image" size={22} color={colors.primary} />
                  <Text style={styles.addPhotoText}>Add Photos</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>

          {/* Dynamic Category-Specific Spec Sheet */}
          {category ? (
            <View style={styles.formCard}>
              <View style={styles.specHeaderRow}>
                <Feather name="cpu" size={18} color={colors.primary} />
                <Text style={styles.cardHeaderTitle}>{category} Specifications</Text>
              </View>

              {/* Brand Selector for All Categories */}
              <TouchableOpacity style={styles.selector} onPress={() => brandSheetRef.current?.show()}>
                <Text style={styles.selectorLabel}>Brand / Manufacturer</Text>
                <View style={styles.selectorRow}>
                  <Text style={[styles.selectorValue, !brand && { color: colors.textTertiary }]}>
                    {brand || 'Select brand'}
                  </Text>
                  <Feather name="chevron-down" size={18} color={colors.textSecondary} />
                </View>
              </TouchableOpacity>

              {/* Laptop Fields */}
              {category === 'Laptop' && (
                <>
                  <AnimatedInput 
                    label="Processor (CPU)" 
                    value={processor} 
                    onChangeText={setProcessor} 
                    placeholder="e.g. Intel Core i7 12th Gen / Apple M2"
                  />
                  <View style={styles.inputSplitRow}>
                    <View style={{ flex: 1 }}>
                      <AnimatedInput 
                        label="RAM (GB)" 
                        value={ram} 
                        onChangeText={setRam} 
                        keyboardType="numeric" 
                        placeholder="e.g. 16"
                        error={ramErr}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AnimatedInput 
                        label="Storage" 
                        value={storage} 
                        onChangeText={setStorage} 
                        placeholder="e.g. 512GB NVMe SSD"
                      />
                    </View>
                  </View>
                  <View style={styles.inputSplitRow}>
                    <View style={{ flex: 1 }}>
                      <AnimatedInput 
                        label="Screen Size" 
                        value={screenSize} 
                        onChangeText={setScreenSize} 
                        placeholder="e.g. 15.6 inch"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AnimatedInput 
                        label="Battery Health (%)" 
                        value={batteryHealth} 
                        onChangeText={setBatteryHealth} 
                        keyboardType="numeric" 
                        placeholder="e.g. 88"
                      />
                    </View>
                  </View>
                  <AnimatedInput 
                    label="Year of Purchase" 
                    value={yearOfPurchase} 
                    onChangeText={setYearOfPurchase} 
                    keyboardType="numeric" 
                    placeholder="e.g. 2023"
                  />
                </>
              )}

              {/* Calculator Fields */}
              {category === 'Calculator' && (
                <AnimatedInput 
                  label="Exact Model Number *" 
                  value={model} 
                  onChangeText={setModel} 
                  placeholder="e.g. fx-991EX ClassWiz / TI-84 Plus"
                />
              )}

              {/* Tablet Fields */}
              {category === 'Tablet' && (
                <>
                  <View style={styles.inputSplitRow}>
                    <View style={{ flex: 1 }}>
                      <AnimatedInput 
                        label="Storage Capacity" 
                        value={storage} 
                        onChangeText={setStorage} 
                        placeholder="e.g. 128GB"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AnimatedInput 
                        label="Screen Size" 
                        value={screenSize} 
                        onChangeText={setScreenSize} 
                        placeholder="e.g. 10.9 inch"
                      />
                    </View>
                  </View>
                  <TouchableOpacity 
                    style={[styles.toggleCheckboxRow, hasStylus && styles.toggleCheckboxRowActive]} 
                    onPress={() => setHasStylus(!hasStylus)}
                  >
                    <Feather name={hasStylus ? "check-square" : "square"} size={18} color={hasStylus ? colors.primary : colors.textSecondary} />
                    <Text style={styles.toggleCheckboxText}>Includes Stylus / Apple Pencil / S-Pen</Text>
                  </TouchableOpacity>
                </>
              )}

              {/* Accessory Fields */}
              {category === 'Accessory' && (
                <>
                  <TouchableOpacity style={styles.selector} onPress={() => accessoryTypeSheetRef.current?.show()}>
                    <Text style={styles.selectorLabel}>Accessory Type</Text>
                    <View style={styles.selectorRow}>
                      <Text style={[styles.selectorValue, !accessoryType && { color: colors.textTertiary }]}>
                        {accessoryType || 'Select accessory type'}
                      </Text>
                      <Feather name="chevron-down" size={18} color={colors.textSecondary} />
                    </View>
                  </TouchableOpacity>
                  <AnimatedInput 
                    label="Compatible With (optional)" 
                    value={compatibleWith} 
                    onChangeText={setCompatibleWith} 
                    placeholder="e.g. MacBook Pro, USB-C Laptops, All Phones"
                  />
                </>
              )}
            </View>
          ) : null}

          {/* Working Condition Verification Checklist */}
          {(category === 'Laptop' || category === 'Tablet') && (
            <View style={styles.formCard}>
              <View style={styles.specHeaderRow}>
                <Feather name="check-circle" size={18} color={colors.accent} />
                <Text style={styles.cardHeaderTitle}>Seller Condition Verification</Text>
              </View>
              <Text style={styles.cardSubText}>
                Check all that apply. Verified badges will appear on your listing to increase buyer trust.
              </Text>

              <TouchableOpacity style={styles.checkItemRow} onPress={() => toggleChecklistItem('bootsProperly')}>
                <Feather name={checklist.bootsProperly ? "check-square" : "square"} size={20} color={checklist.bootsProperly ? colors.accent : colors.textSecondary} />
                <Text style={styles.checkItemLabel}>Powers on & boots into OS properly</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.checkItemRow} onPress={() => toggleChecklistItem('batteryHoldsCharge')}>
                <Feather name={checklist.batteryHoldsCharge ? "check-square" : "square"} size={20} color={checklist.batteryHoldsCharge ? colors.accent : colors.textSecondary} />
                <Text style={styles.checkItemLabel}>Battery holds normal charge without charger</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.checkItemRow} onPress={() => toggleChecklistItem('screenHealthy')}>
                <Feather name={checklist.screenHealthy ? "check-square" : "square"} size={20} color={checklist.screenHealthy ? colors.accent : colors.textSecondary} />
                <Text style={styles.checkItemLabel}>Screen clean (no dead pixels, lines, or spots)</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.checkItemRow} onPress={() => toggleChecklistItem('keyboardFunctional')}>
                <Feather name={checklist.keyboardFunctional ? "check-square" : "square"} size={20} color={checklist.keyboardFunctional ? colors.accent : colors.textSecondary} />
                <Text style={styles.checkItemLabel}>All keyboard keys & trackpad work</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.checkItemRow} onPress={() => toggleChecklistItem('portsWorking')}>
                <Feather name={checklist.portsWorking ? "check-square" : "square"} size={20} color={checklist.portsWorking ? colors.accent : colors.textSecondary} />
                <Text style={styles.checkItemLabel}>All USB/Type-C/HDMI ports tested & working</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Warranty & Receipt Trust Section */}
          <View style={styles.formCard}>
            <View style={styles.specHeaderRow}>
              <Feather name="shield" size={18} color={colors.primary} />
              <Text style={styles.cardHeaderTitle}>Warranty & Receipt</Text>
            </View>

            <TouchableOpacity 
              style={[styles.toggleCheckboxRow, hasReceipt && styles.toggleCheckboxRowActive]} 
              onPress={() => setHasReceipt(!hasReceipt)}
            >
              <Feather name={hasReceipt ? "check-square" : "square"} size={18} color={hasReceipt ? colors.primary : colors.textSecondary} />
              <Text style={styles.toggleCheckboxText}>Has original box and/or purchase receipt</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.toggleCheckboxRow, hasWarranty && styles.toggleCheckboxRowActive]} 
              onPress={() => setHasWarranty(!hasWarranty)}
            >
              <Feather name={hasWarranty ? "check-square" : "square"} size={18} color={hasWarranty ? colors.primary : colors.textSecondary} />
              <Text style={styles.toggleCheckboxText}>Device is under active manufacturer/shop warranty</Text>
            </TouchableOpacity>

            {hasWarranty && (
              <AnimatedInput 
                label="Warranty Valid Until" 
                value={warrantyUntil} 
                onChangeText={setWarrantyUntil} 
                placeholder="e.g. December 2025 or 6 Months"
              />
            )}
          </View>

          {/* Bulk / Lot Bundle Listings */}
          <View style={styles.formCard}>
            <View style={styles.specHeaderRow}>
              <Feather name="package" size={18} color="#8B5CF6" />
              <Text style={styles.cardHeaderTitle}>Bundle / Lot Listing</Text>
            </View>
            <Text style={styles.cardSubText}>
              Selling multiple accessories or items together as one unit?
            </Text>

            <TouchableOpacity 
              style={[styles.toggleCheckboxRow, isBundle && styles.toggleCheckboxRowActive]} 
              onPress={() => setIsBundle(!isBundle)}
            >
              <Feather name={isBundle ? "check-square" : "square"} size={18} color={isBundle ? "#8B5CF6" : colors.textSecondary} />
              <Text style={styles.toggleCheckboxText}>List as Multi-Item Bundle</Text>
            </TouchableOpacity>

            {isBundle && (
              <View style={styles.bundleBox}>
                <View style={styles.bundleInputRow}>
                  <TextInput 
                    style={styles.bundleInput}
                    placeholder="Add item name (e.g. Laptop Sleeve)"
                    placeholderTextColor={colors.textTertiary}
                    value={bundleInput}
                    onChangeText={setBundleInput}
                  />
                  <TouchableOpacity style={styles.addBundleBtn} onPress={addBundleItem}>
                    <Feather name="plus" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>

                <View style={styles.bundleChipsWrap}>
                  {bundleItems.map((item, idx) => (
                    <View key={idx} style={styles.bundleChip}>
                      <Text style={styles.bundleChipText}>{item}</Text>
                      <TouchableOpacity onPress={() => removeBundleItem(idx)}>
                        <Feather name="x" size={14} color="#8B5CF6" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>

          {/* Description */}
          <View style={styles.formCard}>
            <Text style={styles.cardHeaderTitle}>Description (Optional)</Text>
            <AnimatedInput 
              label="Additional Notes" 
              value={description} 
              onChangeText={setDescription} 
              multiline
              numberOfLines={3}
              placeholder="Mention any wear, included accessories, or negotiation flexibility..."
            />

            <AnimatedButton 
              title="Publish Tech Listing" 
              onPress={handleSubmit} 
              loading={loading} 
              disabled={!isFormFilled}
              style={[styles.submitBtn, !isFormFilled && { opacity: 0.5 }]}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {showSuccessAnim && (
        <View style={styles.successOverlay}>
          <SuccessLottie visible={showSuccessAnim} />
        </View>
      )}

      {/* Category Picker Sheet */}
      <BottomSheet ref={categorySheetRef} title="Select Category">
        {categories.map(cat => (
          <TouchableOpacity 
            key={cat} 
            style={styles.sheetItem}
            onPress={() => {
              setCategory(cat);
              setBrand('');
              categorySheetRef.current?.hide();
            }}
          >
            <Text style={styles.sheetItemText}>{cat}</Text>
          </TouchableOpacity>
        ))}
      </BottomSheet>

      {/* Brand Picker Sheet */}
      <BottomSheet ref={brandSheetRef} title="Select Brand">
        {(brandsList[category] || brandsList.Other).map(b => (
          <TouchableOpacity 
            key={b} 
            style={styles.sheetItem}
            onPress={() => {
              setBrand(b);
              brandSheetRef.current?.hide();
            }}
          >
            <Text style={styles.sheetItemText}>{b}</Text>
          </TouchableOpacity>
        ))}
      </BottomSheet>

      {/* Accessory Type Sheet */}
      <BottomSheet ref={accessoryTypeSheetRef} title="Select Accessory Type">
        {accessoryTypes.map(t => (
          <TouchableOpacity 
            key={t} 
            style={styles.sheetItem}
            onPress={() => {
              setAccessoryType(t);
              accessoryTypeSheetRef.current?.hide();
            }}
          >
            <Text style={styles.sheetItemText}>{t}</Text>
          </TouchableOpacity>
        ))}
      </BottomSheet>

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: spacing.xl, 
    paddingVertical: spacing.md, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  iconBtn: { padding: spacing.xs },
  scrollContainer: { padding: spacing.xl, gap: spacing.base, paddingBottom: 60 },
  formCard: { 
    backgroundColor: colors.surface, 
    borderRadius: radii.lg, 
    padding: spacing.xl, 
    ...shadows.card, 
    borderWidth: 1, 
    borderColor: colors.border,
    gap: spacing.sm 
  },
  cardHeaderTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  cardSubText: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.xs },
  specHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 2 },
  selector: { 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    padding: spacing.base, 
    backgroundColor: colors.surface,
    marginBottom: spacing.xs 
  },
  selectorLabel: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: 4 },
  selectorRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  selectorValue: { ...typography.bodyLarge, color: colors.text, fontWeight: '600' },
  errorText: { ...typography.bodySmall, color: colors.danger, marginTop: 4 },
  sectionLabel: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.xs, marginBottom: 4, fontWeight: '600' },
  radioRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  radioCard: { 
    flex: 1, 
    paddingVertical: spacing.sm, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    alignItems: 'center', 
    backgroundColor: colors.surface 
  },
  radioCardActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  radioText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  radioTextActive: { color: colors.primary, fontWeight: '700' },
  inputSplitRow: { flexDirection: 'row', gap: spacing.md },
  toggleCheckboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: spacing.xs
  },
  toggleCheckboxRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  toggleCheckboxText: { ...typography.body, color: colors.text, fontWeight: '500', flex: 1 },
  checkItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  checkItemLabel: { ...typography.body, color: colors.text, flex: 1 },
  photoList: { gap: spacing.md, paddingVertical: spacing.xs },
  addPhotoBox: {
    width: 80,
    height: 80,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.primarySoft
  },
  addPhotoText: { fontSize: 10, color: colors.primary, fontWeight: '700', marginTop: 4 },
  photoThumb: {
    width: 80,
    height: 80,
    borderRadius: radii.md,
    overflow: 'hidden',
    position: 'relative'
  },
  thumbImg: { width: '100%', height: '100%' },
  removePhotoBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: radii.full,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bundleBox: { gap: spacing.sm, marginTop: spacing.xs },
  bundleInputRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  bundleInput: {
    flex: 1,
    height: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    ...typography.body,
    color: colors.text
  },
  addBundleBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.sm,
    backgroundColor: '#8B5CF6',
    alignItems: 'center',
    justifyContent: 'center'
  },
  bundleChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  bundleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: spacing.md,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: '#8B5CF6'
  },
  bundleChipText: { ...typography.bodySmall, color: '#8B5CF6', fontWeight: '600' },
  submitBtn: { marginTop: spacing.md },
  successOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255, 255, 255, 0.9)', justifyContent: 'center', alignItems: 'center', zIndex: 9999 },
  sheetItem: { paddingVertical: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border },
  sheetItemText: { ...typography.bodyLarge, color: colors.text }
});
