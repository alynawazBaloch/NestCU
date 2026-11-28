import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export const saveToken = async (key, value) => {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch (error) {
    try {
      await AsyncStorage.setItem(key, value);
    } catch (e) {
      console.error('Error saving to secure store:', error);
    }
  }
};

export const getToken = async (key) => {
  try {
    if (Platform.OS === 'web') {
      return await AsyncStorage.getItem(key);
    }
    const val = await SecureStore.getItemAsync(key);
    if (val !== null && val !== undefined) return val;
    return await AsyncStorage.getItem(key);
  } catch (error) {
    try {
      return await AsyncStorage.getItem(key);
    } catch (e) {
      console.error('Error reading from secure store:', error);
      return null;
    }
  }
};

export const deleteToken = async (key) => {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
    await AsyncStorage.removeItem(key);
  } catch (error) {
    try {
      await AsyncStorage.removeItem(key);
    } catch (e) {
      console.error('Error deleting from secure store:', error);
    }
  }
};
