import * as ImagePicker from 'expo-image-picker';

/**
 * Returns image mediaTypes compatible with modern Expo SDKs (['images']) and older enum runtimes.
 */
export const getSafeImageMediaTypes = () => {
  if (ImagePicker.MediaType?.Images) {
    return [ImagePicker.MediaType.Images];
  }
  return ['images'];
};

export async function pickImagesFromLibrarySafely(options = {}) {
  try {
    const permRes = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permRes?.granted && permRes?.status !== 'granted') {
      return { granted: false, canceled: true, assets: [], error: 'Permission to access photo library is required.' };
    }

    const pickerOptions = {
      quality: 0.8,
      ...options,
      mediaTypes: getSafeImageMediaTypes(),
    };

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

    if (!result?.canceled && Array.isArray(result?.assets) && result.assets.length > 0) {
      return { granted: true, canceled: false, assets: result.assets, error: null };
    }
    return { granted: true, canceled: true, assets: [], error: null };
  } catch (err) {
    console.warn('pickImagesFromLibrarySafely error:', err?.message || err);
    return { granted: false, canceled: true, assets: [], error: err?.message || 'Failed to pick image' };
  }
}

export async function takePhotoWithCameraSafely(options = {}) {
  try {
    const permRes = await ImagePicker.requestCameraPermissionsAsync();
    if (!permRes?.granted && permRes?.status !== 'granted') {
      return { granted: false, canceled: true, assets: [], error: 'Permission to access camera is required.' };
    }

    const result = await ImagePicker.launchCameraAsync({
      quality: 0.8,
      ...options,
    });

    if (!result?.canceled && Array.isArray(result?.assets) && result.assets.length > 0) {
      return { granted: true, canceled: false, assets: result.assets, error: null };
    }
    return { granted: true, canceled: true, assets: [], error: null };
  } catch (err) {
    console.warn('takePhotoWithCameraSafely error:', err?.message || err);
    return { granted: false, canceled: true, assets: [], error: err?.message || 'Failed to capture photo' };
  }
}
