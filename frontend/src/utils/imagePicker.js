import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import api from './api';

const getImageMediaTypes = () => {
  if (ImagePicker.MediaType?.Images) {
    return [ImagePicker.MediaType.Images];
  }
  return ['images'];
};

const normalizeAsset = (asset, idx = 0) => {
  if (!asset) return null;
  if (typeof asset === 'string') {
    const ext = asset.split('.').pop()?.split('?')[0]?.toLowerCase() || 'jpg';
    const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) ? ext : 'jpg';
    return {
      uri: asset,
      name: `photo_${Date.now()}_${idx}.${safeExt}`,
      type: safeExt === 'png' ? 'image/png' : safeExt === 'webp' ? 'image/webp' : 'image/jpeg',
    };
  }
  const mime = asset.mimeType && asset.mimeType.includes('/') ? asset.mimeType : 'image/jpeg';
  const extFromMime = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  const rawName = asset.fileName || `photo_${Date.now()}_${idx}.${extFromMime}`;
  const safeName = rawName.includes('.') ? rawName : `${rawName}.${extFromMime}`;
  return {
    uri: asset.uri,
    name: safeName,
    type: mime,
    file: asset.file,
    width: asset.width,
    height: asset.height,
  };
};

const showPermissionAlert = (title, message) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}: ${message}`);
  } else {
    Alert.alert(title, message);
  }
};

/**
 * Opens the user's real device gallery using expo-image-picker.
 * Returns an array of normalized `{ uri, name, type, file }` objects, or `null` if canceled/denied.
 */
export async function pickImageFromGallery({ allowsMultiple = false, maxCount = 5, allowsEditing = false, aspect } = {}) {
  try {
    const permRes = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permRes?.granted && permRes?.status !== 'granted') {
      showPermissionAlert(
        'Gallery Permission Required',
        'NestCU needs access to your photo library so you can select real photos from your device.'
      );
      return null;
    }

    const pickerOptions = {
      mediaTypes: getImageMediaTypes(),
      allowsMultipleSelection: allowsMultiple,
      selectionLimit: allowsMultiple ? maxCount : 1,
      quality: 0.75,
    };

    if (!allowsMultiple && allowsEditing) {
      pickerOptions.allowsEditing = true;
      if (aspect) pickerOptions.aspect = aspect;
    }

    let result;
    try {
      result = await ImagePicker.launchImageLibraryAsync(pickerOptions);
    } catch (firstErr) {
      if (ImagePicker.MediaTypeOptions?.Images) {
        result = await ImagePicker.launchImageLibraryAsync({
          ...pickerOptions,
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
        });
      } else {
        throw firstErr;
      }
    }

    if (result?.canceled || !Array.isArray(result?.assets) || result.assets.length === 0) {
      return null;
    }

    const normalized = result.assets
      .slice(0, allowsMultiple ? maxCount : 1)
      .map((asset, idx) => normalizeAsset(asset, idx))
      .filter((a) => a && a.uri);

    return normalized.length > 0 ? normalized : null;
  } catch (err) {
    console.warn('pickImageFromGallery error:', err?.message || err);
    showPermissionAlert('Gallery Error', err?.message || 'Unable to open device gallery.');
    return null;
  }
}

/**
 * Opens the device camera using expo-image-picker and returns a normalized `{ uri, name, type, file }` object or `null`.
 */
export async function pickPhotoFromCamera({ allowsEditing = true, aspect = [4, 3] } = {}) {
  try {
    const permRes = await ImagePicker.requestCameraPermissionsAsync();
    if (!permRes?.granted && permRes?.status !== 'granted') {
      showPermissionAlert(
        'Camera Permission Required',
        'NestCU needs camera access to take a photo.'
      );
      return null;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: getImageMediaTypes(),
      quality: 0.75,
      allowsEditing,
      aspect,
    });

    if (result?.canceled || !Array.isArray(result?.assets) || result.assets.length === 0) {
      return null;
    }

    return normalizeAsset(result.assets[0], 0);
  } catch (err) {
    console.warn('pickPhotoFromCamera error:', err?.message || err);
    showPermissionAlert('Camera Error', err?.message || 'Unable to open camera.');
    return null;
  }
}

/**
 * Checks whether an asset/URI is a local device file needing multipart upload.
 */
export const isLocalImageAsset = (assetOrUri) => {
  if (!assetOrUri) return false;
  if (typeof assetOrUri === 'object' && (assetOrUri.file || assetOrUri.uri)) {
    const uri = assetOrUri.uri || '';
    return /^(file:|content:|ph:|assets-library:|blob:|data:)/i.test(uri) || Boolean(assetOrUri.file);
  }
  if (typeof assetOrUri === 'string') {
    return /^(file:|content:|ph:|assets-library:|blob:|data:)/i.test(assetOrUri);
  }
  return false;
};

/**
 * Appends a local image asset (or Web File/Blob) safely to a FormData instance.
 */
export async function appendAssetToFormData(formData, fieldName, assetOrUri, prefix = 'photo', idx = 0) {
  const asset = normalizeAsset(assetOrUri, idx);
  if (!asset || !asset.uri) return;

  if (Platform.OS === 'web') {
    let fileOrBlob = asset.file || null;
    if (!fileOrBlob) {
      const response = await fetch(asset.uri);
      fileOrBlob = await response.blob();
    }
    formData.append(fieldName, fileOrBlob, asset.name || `${prefix}_${Date.now()}_${idx}.jpg`);
  } else {
    formData.append(fieldName, {
      uri: asset.uri,
      name: asset.name || `${prefix}_${Date.now()}_${idx}.jpg`,
      type: asset.type || 'image/jpeg',
    });
  }
}

/**
 * Uploads a single normalized asset (or local URI) to Cloudinary via `/api/uploads/image`
 * and returns the permanent HTTPS Cloudinary URL.
 */
export async function uploadSingleImage(assetOrUri, folder = 'uploads') {
  if (!assetOrUri) return null;
  if (typeof assetOrUri === 'string' && /^https?:\/\//i.test(assetOrUri)) {
    return assetOrUri;
  }
  if (typeof assetOrUri === 'object' && assetOrUri.uri && /^https?:\/\//i.test(assetOrUri.uri) && !assetOrUri.file) {
    return assetOrUri.uri;
  }

  const formData = new FormData();
  formData.append('folder', folder);
  await appendAssetToFormData(formData, 'photo', assetOrUri, folder, 0);

  const res = await api.post('/uploads/image', formData, {
    timeout: 60000,
    headers: { 'X-Skip-Cold-Start-Retry': 'true' },
  });

  const url = res.data?.url || res.data?.imageUrl;
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    throw new Error('Server did not return a permanent image URL.');
  }
  return url;
}
