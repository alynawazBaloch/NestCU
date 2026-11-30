import { Platform } from 'react-native';
import api from './api';
import { useAuthStore } from '../store/authStore';

/**
 * Uploads a selected avatar image to Cloudinary via the backend and immediately
 * persists the returned permanent HTTPS URL in authStore + AsyncStorage.
 */
export async function uploadAvatarAsset(assetOrUri) {
  const uri = typeof assetOrUri === 'string' ? assetOrUri : assetOrUri?.uri;
  if (!uri && !(typeof assetOrUri === 'object' && assetOrUri?.file)) {
    throw new Error('No image selected');
  }

  const rawMime = typeof assetOrUri === 'object' ? assetOrUri?.mimeType : '';
  const mimeType = rawMime && rawMime.includes('/') ? rawMime : 'image/jpeg';
  const rawName = (typeof assetOrUri === 'object' && assetOrUri?.fileName) || 'avatar.jpg';
  const fileName = rawName.includes('.') ? rawName : 'avatar.jpg';

  const formData = new FormData();
  if (Platform.OS === 'web') {
    let fileOrBlob = typeof assetOrUri === 'object' ? assetOrUri?.file : null;
    if (!fileOrBlob && uri) {
      const response = await fetch(uri);
      fileOrBlob = await response.blob();
    }
    if (!fileOrBlob) {
      throw new Error('Could not read selected image');
    }
    formData.append('avatar', fileOrBlob, fileName);
  } else {
    formData.append('avatar', {
      uri,
      name: fileName,
      type: mimeType,
    });
  }

  const res = await api.post('/profile/avatar', formData, {
    headers: { 'Content-Type': undefined },
    transformRequest: (data) => data,
    timeout: 60000,
  });

  const uploadedUrl =
    res.data?.avatarUrl ||
    res.data?.url ||
    res.data?.user?.avatarUrl ||
    '';

  if (!uploadedUrl || typeof uploadedUrl !== 'string' || !/^https?:\/\//i.test(uploadedUrl)) {
    throw new Error('Server did not return a permanent image URL');
  }

  useAuthStore.getState().updateUser({ avatarUrl: uploadedUrl });
  return uploadedUrl;
}
