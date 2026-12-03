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
  ActivityIndicator,
  Modal,
  TextInput,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import AnimatedInput from '../../components/animated/AnimatedInput';
import AnimatedButton from '../../components/animated/AnimatedButton';
import SuccessLottie from '../../components/animated/SuccessLottie';
import Toast from '../../components/animated/Toast';
import BookCoverPlaceholder from '../../components/books/BookCoverPlaceholder';
import api from '../../utils/api';
import { validateISBN, formatISBN, fetchBookByISBN } from '../../utils/isbn';
import { pickImageFromGallery, appendAssetToFormData, isLocalImageAsset } from '../../utils/imagePicker';
import { invalidateCache } from '../../utils/queryCache';

const CONDITION_COLORS = {
  'Like New': { text: '#059669', bg: '#D1FAE5', border: '#10B981' },
  'Good': { text: '#2563EB', bg: '#DBEAFE', border: '#3B82F6' },
  'Fair': { text: '#D97706', bg: '#FEF3C7', border: '#F59E0B' },
  'Poor': { text: '#DC2626', bg: '#FEE2E2', border: '#EF4444' }
};

export default function ListBookScreen({ navigation }) {
  const toastRef = useRef(null);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [isbn, setIsbn] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [semester, setSemester] = useState('');
  const [condition, setCondition] = useState('Good');
  const [exchangeOnly, setExchangeOnly] = useState(false);
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [coverPhoto, setCoverPhoto] = useState(null);

  // Course Bundle state
  const [isBundle, setIsBundle] = useState(false);
  const [bundleItems, setBundleItems] = useState([
    { title: '', author: '', condition: 'Good' },
    { title: '', author: '', condition: 'Good' }
  ]);

  // Barcode Scanner Modal State
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scannedIsbnInput, setScannedIsbnInput] = useState('');
  const [scanningLookup, setScanningLookup] = useState(false);

  // Fair-Price Indicator State
  const [fairPriceHint, setFairPriceHint] = useState(null);
  const [fetchingFairPrice, setFetchingFairPrice] = useState(false);

  const [loading, setLoading] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);

  const [titleErr, setTitleErr] = useState('');
  const [authorErr, setAuthorErr] = useState('');
  const [priceErr, setPriceErr] = useState('');
  const [isbnErr, setIsbnErr] = useState('');

  // Live Fair-Price fetch on course code change
  useEffect(() => {
    if (!courseCode || courseCode.trim().length < 3) {
      setFairPriceHint(null);
      return;
    }

    const timer = setTimeout(async () => {
      setFetchingFairPrice(true);
      try {
        const res = await api.get(`/books/fair-price?courseCode=${encodeURIComponent(courseCode.trim())}`);
        if (res.data?.hasData) {
          setFairPriceHint(res.data.hint);
        } else {
          setFairPriceHint(null);
        }
      } catch (e) {
        setFairPriceHint(null);
      } finally {
        setFetchingFairPrice(false);
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [courseCode]);

  // Handle ISBN lookup from Open Library
  const handlePerformIsbnLookup = async (isbnToLookup) => {
    const formatted = formatISBN(isbnToLookup || isbn);
    if (!formatted) {
      setIsbnErr('Please enter an ISBN to look up');
      return;
    }

    if (!validateISBN(formatted)) {
      setIsbnErr('Invalid ISBN-10 or ISBN-13 checksum');
      return;
    }

    setIsbnErr('');
    setScanningLookup(true);

    try {
      const bookData = await fetchBookByISBN(formatted);
      if (bookData.title) setTitle(bookData.title);
      if (bookData.author) setAuthor(bookData.author);
      if (bookData.coverPhoto) setCoverPhoto(bookData.coverPhoto);
      setIsbn(formatted);
      setScannerVisible(false);
      toastRef.current?.show('Auto-filled details from Open Library!', 'success');
    } catch (err) {
      setIsbn(formatted);
      setScannerVisible(false);
      toastRef.current?.show(err.message || 'Lookup failed, scanned ISBN pre-filled', 'info');
    } finally {
      setScanningLookup(false);
    }
  };

  // Bundle Item Handlers
  const handleAddBundleItem = () => {
    setBundleItems(prev => [...prev, { title: '', author: '', condition: 'Good' }]);
  };

  const handleRemoveBundleItem = (index) => {
    if (bundleItems.length <= 1) return;
    setBundleItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleUpdateBundleItem = (index, field, value) => {
    setBundleItems(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const validate = () => {
    let valid = true;
    setTitleErr('');
    setAuthorErr('');
    setPriceErr('');
    setIsbnErr('');

    if (isbn && !validateISBN(formatISBN(isbn))) {
      setIsbnErr('Invalid ISBN checksum format');
      valid = false;
    }

    if (isBundle) {
      if (!title) { setTitleErr('Bundle title is required (e.g. CS-301 Full Pack)'); valid = false; }
      const validItems = bundleItems.filter(b => b.title.trim() && b.author.trim());
      if (validItems.length < 2) {
        toastRef.current?.show('Please add at least 2 books to the bundle', 'error');
        valid = false;
      }
    } else {
      if (!title) { setTitleErr('Title is required'); valid = false; }
      if (!author) { setAuthorErr('Author is required'); valid = false; }
    }

    if (!exchangeOnly) {
      if (!price) { setPriceErr('Price is required'); valid = false; }
      else if (parseFloat(price) < 0) { setPriceErr('Price cannot be negative'); valid = false; }
    }

    return valid;
  };

  const handlePickCoverPhoto = async () => {
    const assets = await pickImageFromGallery({ allowsMultiple: false });
    if (assets && assets[0]) {
      setCoverPhoto(assets[0]);
    }
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);

    try {
      if (isLocalImageAsset(coverPhoto)) {
        const formData = new FormData();
        formData.append('title', title.trim());
        formData.append('author', isBundle ? 'Multiple Authors' : author.trim());
        if (!isBundle && formatISBN(isbn)) {
          formData.append('isbn', formatISBN(isbn));
        }
        if (courseCode.trim()) formData.append('courseCode', courseCode.trim());
        if (semester.trim()) formData.append('semester', semester.trim());
        formData.append('condition', condition);
        formData.append('exchangeOnly', String(exchangeOnly));
        formData.append('isBundle', String(isBundle));
        formData.append('bundleItems', JSON.stringify(isBundle ? bundleItems : []));
        if (!exchangeOnly && price !== '') {
          formData.append('price', String(parseFloat(price)));
        }
        if (description.trim()) formData.append('description', description.trim());
        await appendAssetToFormData(formData, 'photos', coverPhoto, 'book', 0);
        await api.post('/books', formData, { timeout: 60000 });
      } else {
        const payload = {
          title: title.trim(),
          author: isBundle ? 'Multiple Authors' : author.trim(),
          isbn: isBundle ? undefined : formatISBN(isbn),
          courseCode: courseCode.trim(),
          semester: semester.trim(),
          condition,
          exchangeOnly,
          isBundle,
          bundleItems: isBundle ? bundleItems : [],
          price: exchangeOnly ? null : parseFloat(price),
          coverPhoto: typeof coverPhoto === 'string' ? coverPhoto : null,
          description: description.trim()
        };
        await api.post('/books', payload);
      }

      invalidateCache('books');
      invalidateCache('home');
      invalidateCache('explore');

      setShowSuccessAnim(true);

      setTimeout(() => {
        toastRef.current?.show(isBundle ? 'Course bundle listed successfully!' : 'Book listed successfully!', 'success');
        setTimeout(() => {
          navigation.replace('MyBookListings');
        }, 1500);
      }, 1000);
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to list book';
      toastRef.current?.show(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const isFormFilled = isBundle ? (title && (exchangeOnly || price)) : (title && author && (exchangeOnly || price));

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity 
            onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('BookMarketplace')} 
            style={styles.backBtn}
            hitSlop={10}
          >
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Sell or Exchange Book</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
          {/* Quick Barcode Scanner Prompt Banner */}
          <TouchableOpacity 
            style={styles.scanBanner}
            onPress={() => setScannerVisible(true)}
            activeOpacity={0.85}
          >
            <View style={styles.scanBannerIcon}>
              <Feather name="camera" size={22} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.scanBannerTitle}>Auto-Fill with ISBN Scanner 📷</Text>
              <Text style={styles.scanBannerSub}>Scan barcode to auto-fill Title, Author & Cover in 15 seconds</Text>
            </View>
            <Feather name="chevron-right" size={20} color={colors.primary} />
          </TouchableOpacity>

          <View style={styles.formCard}>
            {/* Live Cover Preview & Gallery Picker */}
            <View style={styles.previewContainer}>
              <BookCoverPlaceholder 
                title={title || 'Book Title Preview'} 
                author={author || 'Author Name'}
                courseCode={courseCode}
                coverPhoto={typeof coverPhoto === 'string' ? coverPhoto : coverPhoto?.uri || null}
                isBundle={isBundle}
                height={120}
              />
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                <TouchableOpacity
                  onPress={handlePickCoverPhoto}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 10,
                    borderRadius: radii.md,
                    borderWidth: 1,
                    borderColor: colors.primary,
                    backgroundColor: colors.primaryLight,
                  }}
                >
                  <Feather name="image" size={16} color={colors.primary} />
                  <Text style={{ ...typography.bodySmall, color: colors.primary, fontWeight: '700' }}>
                    {coverPhoto ? 'Change Cover Photo' : 'Add Cover Photo'}
                  </Text>
                </TouchableOpacity>
                {coverPhoto ? (
                  <TouchableOpacity
                    onPress={() => setCoverPhoto(null)}
                    style={{
                      paddingHorizontal: spacing.base,
                      justifyContent: 'center',
                      borderRadius: radii.md,
                      borderWidth: 1,
                      borderColor: colors.danger,
                    }}
                  >
                    <Feather name="trash-2" size={16} color={colors.danger} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {/* Bundle Toggle */}
            <View style={styles.bundleToggleCard}>
              <View style={{ flex: 1, paddingRight: spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Feather name="package" size={18} color={colors.primary} />
                  <Text style={styles.bundleToggleTitle}>Course Bundle Listing 📦</Text>
                </View>
                <Text style={styles.bundleToggleSub}>Sell multiple textbooks as one complete set at a bundle price</Text>
              </View>
              <Switch
                value={isBundle}
                onValueChange={setIsBundle}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={isBundle ? colors.primary : colors.textTertiary}
              />
            </View>

            {/* Basic Listing Fields */}
            <AnimatedInput 
              label={isBundle ? "Bundle Title" : "Book Title"} 
              value={title} 
              onChangeText={setTitle} 
              placeholder={isBundle ? "e.g. CS-301 Complete Course Set (3 Books)" : "e.g. Clean Code"}
              error={titleErr} 
            />

            {!isBundle && (
              <>
                <AnimatedInput 
                  label="Author" 
                  value={author} 
                  onChangeText={setAuthor} 
                  placeholder="e.g. Robert C. Martin"
                  error={authorErr} 
                />

                {/* ISBN with Scan Button */}
                <View style={styles.isbnInputRow}>
                  <View style={{ flex: 1 }}>
                    <AnimatedInput 
                      label="ISBN (optional)" 
                      value={isbn} 
                      onChangeText={(val) => {
                        setIsbn(val);
                        setIsbnErr('');
                      }} 
                      placeholder="e.g. 9780132350884"
                      error={isbnErr}
                    />
                  </View>
                  <TouchableOpacity 
                    style={styles.inlineScanBtn}
                    onPress={() => setScannerVisible(true)}
                  >
                    <Feather name="maximize" size={18} color={colors.primary} />
                    <Text style={styles.inlineScanBtnText}>Scan</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {/* Course Bundle Items Builder */}
            {isBundle && (
              <View style={styles.bundleSection}>
                <View style={styles.bundleHeaderRow}>
                  <Text style={styles.bundleSectionTitle}>Books in this Bundle ({bundleItems.length})</Text>
                  <TouchableOpacity onPress={handleAddBundleItem} style={styles.addItemBtn}>
                    <Feather name="plus-circle" size={16} color={colors.primary} />
                    <Text style={styles.addItemBtnText}>Add Book</Text>
                  </TouchableOpacity>
                </View>

                {bundleItems.map((item, idx) => (
                  <View key={idx} style={styles.bundleItemCard}>
                    <View style={styles.bundleItemHeader}>
                      <Text style={styles.bundleItemNumber}>Book #{idx + 1}</Text>
                      {bundleItems.length > 2 && (
                        <TouchableOpacity onPress={() => handleRemoveBundleItem(idx)}>
                          <Feather name="trash-2" size={16} color={colors.danger} />
                        </TouchableOpacity>
                      )}
                    </View>

                    <TextInput
                      style={styles.bundleInput}
                      placeholder="Book Title"
                      value={item.title}
                      onChangeText={(val) => handleUpdateBundleItem(idx, 'title', val)}
                      placeholderTextColor={colors.textTertiary}
                    />
                    <TextInput
                      style={styles.bundleInput}
                      placeholder="Author"
                      value={item.author}
                      onChangeText={(val) => handleUpdateBundleItem(idx, 'author', val)}
                      placeholderTextColor={colors.textTertiary}
                    />

                    {/* Condition selection for this book */}
                    <View style={styles.miniConditionRow}>
                      {['Like New', 'Good', 'Fair', 'Poor'].map((cond) => {
                        const isSelected = item.condition === cond;
                        const condColor = CONDITION_COLORS[cond];
                        return (
                          <TouchableOpacity
                            key={cond}
                            style={[
                              styles.miniConditionChip,
                              isSelected && { backgroundColor: condColor.bg, borderColor: condColor.border }
                            ]}
                            onPress={() => handleUpdateBundleItem(idx, 'condition', cond)}
                          >
                            <Text style={[styles.miniConditionText, isSelected && { color: condColor.text, fontWeight: '700' }]}>
                              {cond}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Course Code with live Fair-Price hint */}
            <AnimatedInput 
              label="Course Code (optional)" 
              value={courseCode} 
              onChangeText={setCourseCode} 
              placeholder="e.g. CS-301 or CSC241" 
            />

            {/* Fair-Price Hint Banner */}
            {fetchingFairPrice ? (
              <View style={styles.fairPriceBanner}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.fairPriceLoadingText}>Checking fair price data...</Text>
              </View>
            ) : fairPriceHint ? (
              <Animated.View entering={FadeInDown} style={styles.fairPriceBanner}>
                <Feather name="trending-up" size={16} color={colors.primary} />
                <Text style={styles.fairPriceText}>{fairPriceHint}</Text>
              </Animated.View>
            ) : null}

            <AnimatedInput 
              label="Semester (optional)" 
              value={semester} 
              onChangeText={setSemester} 
              keyboardType="numeric" 
              placeholder="e.g. 4" 
            />
            
            {/* Overall Condition Selection */}
            <Text style={styles.sectionLabel}>Overall Condition</Text>
            <View style={styles.radioRow}>
              {['Like New', 'Good', 'Fair', 'Poor'].map(cond => {
                const isSelected = condition === cond;
                const condColor = CONDITION_COLORS[cond];
                return (
                  <TouchableOpacity 
                    key={cond} 
                    style={[
                      styles.radioCard, 
                      isSelected && { backgroundColor: condColor.bg, borderColor: condColor.border }
                    ]}
                    onPress={() => setCondition(cond)}
                  >
                    <Text style={[styles.radioText, isSelected && { color: condColor.text, fontWeight: '700' }]}>
                      {cond}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Exchange Only Toggle */}
            <View style={styles.toggleRow}>
              <View style={{ flex: 1, paddingRight: spacing.sm }}>
                <Text style={styles.toggleTitle}>Exchange Only 🔄</Text>
                <Text style={styles.toggleSub}>Only exchange this book with other students, not sell</Text>
              </View>
              <Switch
                value={exchangeOnly}
                onValueChange={(val) => {
                  setExchangeOnly(val);
                  if (val) setPrice('');
                }}
                trackColor={{ false: colors.border, true: colors.accentLight }}
                thumbColor={exchangeOnly ? colors.accent : colors.textTertiary}
              />
            </View>

            {/* Price field with smooth animation */}
            {!exchangeOnly && (
              <Animated.View entering={FadeInDown} exiting={FadeOutUp}>
                <AnimatedInput
                  label="Price (PKR)"
                  value={price}
                  onChangeText={setPrice}
                  keyboardType="numeric"
                  placeholder="Enter selling price in PKR"
                  error={priceErr}
                />
              </Animated.View>
            )}

            <AnimatedInput 
              label="Description (optional)" 
              value={description} 
              onChangeText={setDescription} 
              multiline
              numberOfLines={3}
              placeholder="Write any details about edition, highlighting, missing pages..."
            />

            <AnimatedButton 
              title={isBundle ? "List Course Bundle 📦" : "List Book 📚"} 
              onPress={handleSubmit} 
              loading={loading} 
              disabled={!isFormFilled}
              style={[styles.submitBtn, !isFormFilled && { opacity: 0.5 }]}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ISBN Barcode Scanner Modal */}
      <Modal visible={scannerVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.scannerModal}>
            <View style={styles.scannerHeader}>
              <Text style={styles.scannerModalTitle}>ISBN Barcode Scanner 📷</Text>
              <TouchableOpacity onPress={() => setScannerVisible(false)} style={styles.closeBtn}>
                <Feather name="x" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.scannerViewport}>
              <Feather name="camera" size={48} color={colors.primary} />
              <Text style={styles.scannerViewportText}>Position the ISBN barcode inside camera</Text>
              <View style={styles.laserLine} />
            </View>

            <Text style={styles.scannerOrText}>OR ENTER / PASTE ISBN</Text>

            <TextInput
              style={styles.scannedInput}
              placeholder="Enter 10 or 13-digit ISBN (e.g. 9780132350884)"
              value={scannedIsbnInput}
              onChangeText={setScannedIsbnInput}
              keyboardType="numeric"
              placeholderTextColor={colors.textTertiary}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity 
                style={styles.mockScanBtn}
                onPress={() => {
                  const demoIsbn = '9780132350884'; // Clean Code
                  setScannedIsbnInput(demoIsbn);
                  handlePerformIsbnLookup(demoIsbn);
                }}
              >
                <Feather name="zap" size={16} color={colors.accent} />
                <Text style={styles.mockScanBtnText}>Simulate Demo Barcode</Text>
              </TouchableOpacity>

              <AnimatedButton
                title="Lookup & Auto-Fill ✨"
                onPress={() => handlePerformIsbnLookup(scannedIsbnInput)}
                loading={scanningLookup}
                style={{ marginTop: spacing.sm }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {showSuccessAnim && (
        <View style={styles.successOverlay}>
          <SuccessLottie visible={showSuccessAnim} />
        </View>
      )}

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  backBtn: { padding: spacing.xs },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  scrollContainer: { padding: spacing.xl },
  scanBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.base,
    borderWidth: 1.5,
    borderColor: colors.primaryLight,
    marginBottom: spacing.base,
    gap: spacing.base,
    ...shadows.card
  },
  scanBannerIcon: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center'
  },
  scanBannerTitle: { ...typography.bodyLarge, fontWeight: '700', color: colors.text },
  scanBannerSub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  formCard: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.xl, ...shadows.card, gap: spacing.sm },
  previewContainer: { marginBottom: spacing.sm },
  bundleToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundAlt,
    padding: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginVertical: spacing.xs
  },
  bundleToggleTitle: { ...typography.body, fontWeight: '700', color: colors.text },
  bundleToggleSub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  isbnInputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inlineScanBtn: {
    height: 48,
    marginTop: 20,
    paddingHorizontal: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  inlineScanBtnText: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  bundleSection: {
    backgroundColor: colors.backgroundAlt,
    borderRadius: radii.md,
    padding: spacing.base,
    marginVertical: spacing.xs,
    gap: spacing.base
  },
  bundleHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bundleSectionTitle: { ...typography.body, fontWeight: '700', color: colors.text },
  addItemBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addItemBtnText: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  bundleItemCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6
  },
  bundleItemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bundleItemNumber: { ...typography.caption, fontWeight: '700', color: colors.primary },
  bundleInput: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    fontSize: 13,
    color: colors.text
  },
  miniConditionRow: { flexDirection: 'row', gap: 4, marginTop: 2 },
  miniConditionChip: {
    flex: 1,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xs,
    alignItems: 'center',
    backgroundColor: colors.surface
  },
  miniConditionText: { fontSize: 10, color: colors.textSecondary, fontWeight: '600' },
  fairPriceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.25)'
  },
  fairPriceLoadingText: { ...typography.caption, color: colors.primary },
  fairPriceText: { ...typography.caption, color: colors.primary, fontWeight: '600', flex: 1 },
  sectionLabel: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.sm, marginBottom: 4 },
  radioRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  radioCard: { width: '47%', paddingVertical: spacing.sm, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, alignItems: 'center', backgroundColor: colors.surface },
  radioText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.base, borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.sm },
  toggleTitle: { ...typography.bodyLarge, color: colors.text, fontWeight: '700' },
  toggleSub: { ...typography.bodySmall, color: colors.textSecondary },
  submitBtn: { marginTop: spacing.base },
  successOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255, 255, 255, 0.9)', justifyContent: 'center', alignItems: 'center', zIndex: 9999 },
  // Modal styles
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.65)', justifyContent: 'flex-end' },
  scannerModal: { backgroundColor: colors.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, padding: spacing.xl, gap: spacing.base },
  scannerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scannerModalTitle: { ...typography.h3, color: colors.text, fontWeight: '800' },
  closeBtn: { padding: spacing.xs },
  scannerViewport: {
    height: 160,
    backgroundColor: colors.backgroundAlt,
    borderRadius: radii.lg,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    gap: spacing.sm
  },
  scannerViewportText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  laserLine: {
    position: 'absolute',
    top: '50%',
    left: 20,
    right: 20,
    height: 2,
    backgroundColor: colors.danger,
    opacity: 0.8
  },
  scannerOrText: { textAlign: 'center', ...typography.label, color: colors.textTertiary, letterSpacing: 1 },
  scannedInput: {
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    ...typography.body,
    color: colors.text
  },
  modalActions: { gap: spacing.xs },
  mockScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    backgroundColor: colors.accentLight,
    borderRadius: radii.md
  },
  mockScanBtnText: { ...typography.bodySmall, color: colors.accent, fontWeight: '700' }
});
