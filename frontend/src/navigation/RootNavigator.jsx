import React, { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { useAuthStore } from '../store/authStore';
import { useTheme } from '../context/ThemeContext';
import SplashScreen from '../screens/auth/SplashScreen';
import OnboardingScreen from '../screens/auth/OnboardingScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import OTPVerificationScreen from '../screens/auth/OTPVerificationScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';
import MainTabNavigator from './MainTabNavigator';

// Admin Panel Screens
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import ListingModerationScreen from '../screens/admin/ListingModerationScreen';
import ReportsScreen from '../screens/admin/ReportsScreen';
import UserManagementScreen from '../screens/admin/UserManagementScreen';
import AcademicModerationScreen from '../screens/admin/AcademicModerationScreen';
import ActivityLogScreen from '../screens/admin/ActivityLogScreen';
import AnnouncementsScreen from '../screens/admin/AnnouncementsScreen';

// Profile & Settings Screens
import EditProfileScreen from '../screens/profile/EditProfileScreen';
import TransactionHistoryScreen from '../screens/profile/TransactionHistoryScreen';
import SettingsScreen from '../screens/profile/SettingsScreen';
import UserProfileScreen from '../screens/profile/UserProfileScreen';
import FriendsManagerScreen from '../screens/profile/FriendsManagerScreen';
import NotificationsScreen from '../screens/notifications/NotificationsScreen';

// Academic Hub Screens
import AcademicHubHomeScreen from '../screens/academic/AcademicHubHomeScreen';
import FYPBoardScreen from '../screens/academic/FYPBoardScreen';
import FYPPostDetailScreen from '../screens/academic/FYPPostDetailScreen';
import CreateFYPPostScreen from '../screens/academic/CreateFYPPostScreen';
import CodingHelpScreen from '../screens/academic/CodingHelpScreen';
import QuestionDetailScreen from '../screens/academic/QuestionDetailScreen';
import AskQuestionScreen from '../screens/academic/AskQuestionScreen';
import LeaderboardScreen from '../screens/academic/LeaderboardScreen';
import ExamPrepScreen from '../screens/academic/ExamPrepScreen';
import ResourceDetailScreen from '../screens/academic/ResourceDetailScreen';
import UploadResourceScreen from '../screens/academic/UploadResourceScreen';
import StudyGroupsScreen from '../screens/academic/StudyGroupsScreen';
import StudyGroupChatScreen from '../screens/academic/StudyGroupChatScreen';

// 1-on-1 Chat, Groups & Directory Screens
import ChatScreen from '../screens/messaging/ChatScreen';
import PeopleDirectoryScreen from '../screens/messaging/PeopleDirectoryScreen';
import CreateGroupScreen from '../screens/messaging/CreateGroupScreen';
import GroupInfoScreen from '../screens/messaging/GroupInfoScreen';

// Rides
import RidesHomeScreen from '../screens/rides/RidesHomeScreen';
import PostRideScreen from '../screens/rides/PostRideScreen';
import RideDetailScreen from '../screens/rides/RideDetailScreen';
import RideLiveTrackingScreen from '../screens/rides/RideLiveTrackingScreen';
import MyRidesScreen from '../screens/rides/MyRidesScreen';
import RateRidePartnerScreen from '../screens/rides/RateRidePartnerScreen';
import FloatingActiveRidePill from '../components/rides/FloatingActiveRidePill';

// Hostels
import HostelListScreen from '../screens/hostels/HostelListScreen';
import HostelDetailScreen from '../screens/hostels/HostelDetailScreen';
import AddHostelListingScreen from '../screens/hostels/AddHostelListingScreen';
import MyHostelListingsScreen from '../screens/hostels/MyHostelListingsScreen';

// Books
import BookMarketplaceScreen from '../screens/books/BookMarketplaceScreen';
import BookDetailScreen from '../screens/books/BookDetailScreen';
import ListBookScreen from '../screens/books/ListBookScreen';
import MyBookListingsScreen from '../screens/books/MyBookListingsScreen';

// Tech
import TechMarketplaceScreen from '../screens/tech/TechMarketplaceScreen';
import TechItemDetailScreen from '../screens/tech/TechItemDetailScreen';
import ListTechItemScreen from '../screens/tech/ListTechItemScreen';
import MyTechListingsScreen from '../screens/tech/MyTechListingsScreen';

const Stack = createStackNavigator();

export default function RootNavigator() {
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const hydrateAuth = useAuthStore((state) => state.hydrateAuth);
  const { colors: activeColors } = useTheme();

  useEffect(() => {
    hydrateAuth();
  }, [hydrateAuth]);

  if (!isHydrated) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: activeColors.background }}>
        <ActivityIndicator size="large" color="#1D4ED8" />
      </View>
    );
  }

  return (
    <>
      <Stack.Navigator
        initialRouteName="Splash"
        screenOptions={{
          headerShown: false,
          cardStyle: { backgroundColor: activeColors.background },
        }}
      >
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        <Stack.Screen name="OTPVerification" component={OTPVerificationScreen} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
        <Stack.Screen name="MainTab" component={MainTabNavigator} />
        
        {/* Admin Panel Stack */}
        <Stack.Screen name="AdminDashboard" component={AdminDashboardScreen} />
        <Stack.Screen name="ListingModeration" component={ListingModerationScreen} />
        <Stack.Screen name="Reports" component={ReportsScreen} />
        <Stack.Screen name="UserManagement" component={UserManagementScreen} />
        <Stack.Screen name="AcademicModeration" component={AcademicModerationScreen} />
        <Stack.Screen name="ActivityLog" component={ActivityLogScreen} />
        <Stack.Screen name="Announcements" component={AnnouncementsScreen} />

        {/* Profile & Settings Stack */}
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="TransactionHistory" component={TransactionHistoryScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="UserProfile" component={UserProfileScreen} />
        <Stack.Screen name="FriendsManager" component={FriendsManagerScreen} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} />

        <Stack.Screen name="AcademicHub" component={AcademicHubHomeScreen} />
        
        {/* Academic Hub Sub-screens */}
        <Stack.Screen name="FYPBoard" component={FYPBoardScreen} />
        <Stack.Screen name="FYPPostDetail" component={FYPPostDetailScreen} />
        <Stack.Screen name="CreateFYPPost" component={CreateFYPPostScreen} />
        <Stack.Screen name="CodingHelp" component={CodingHelpScreen} />
        <Stack.Screen name="QuestionDetail" component={QuestionDetailScreen} />
        <Stack.Screen name="AskQuestion" component={AskQuestionScreen} />
        <Stack.Screen name="Leaderboard" component={LeaderboardScreen} />
        <Stack.Screen name="ExamPrep" component={ExamPrepScreen} />
        <Stack.Screen name="ResourceDetail" component={ResourceDetailScreen} />
        <Stack.Screen name="UploadResource" component={UploadResourceScreen} />
        <Stack.Screen name="StudyGroups" component={StudyGroupsScreen} />
        <Stack.Screen name="StudyGroupChat" component={StudyGroupChatScreen} />

        {/* 1-on-1 Chat, Groups & Directory Stack */}
        <Stack.Screen name="Chat" component={ChatScreen} />
        <Stack.Screen name="PeopleDirectory" component={PeopleDirectoryScreen} />
        <Stack.Screen name="CreateGroup" component={CreateGroupScreen} />
        <Stack.Screen name="GroupInfo" component={GroupInfoScreen} />

        {/* Rides Stack */}
        <Stack.Screen name="RidesHome" component={RidesHomeScreen} />
        <Stack.Screen name="PostRide" component={PostRideScreen} />
        <Stack.Screen name="RideDetail" component={RideDetailScreen} />
        <Stack.Screen name="RideLiveTracking" component={RideLiveTrackingScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MyRides" component={MyRidesScreen} />
        <Stack.Screen name="RateRidePartner" component={RateRidePartnerScreen} />

        {/* Hostels Stack */}
        <Stack.Screen name="HostelList" component={HostelListScreen} />
        <Stack.Screen name="HostelDetail" component={HostelDetailScreen} />
        <Stack.Screen name="AddHostel" component={AddHostelListingScreen} />
        <Stack.Screen name="MyHostelListings" component={MyHostelListingsScreen} />

        {/* Books Stack */}
        <Stack.Screen name="BookMarketplace" component={BookMarketplaceScreen} />
        <Stack.Screen name="BookDetail" component={BookDetailScreen} />
        <Stack.Screen name="ListBook" component={ListBookScreen} />
        <Stack.Screen name="MyBookListings" component={MyBookListingsScreen} />

        {/* Tech Stack */}
        <Stack.Screen name="TechMarketplace" component={TechMarketplaceScreen} />
        <Stack.Screen name="TechItemDetail" component={TechItemDetailScreen} />
        <Stack.Screen name="ListTechItem" component={ListTechItemScreen} />
        <Stack.Screen name="MyTechListings" component={MyTechListingsScreen} />
      </Stack.Navigator>
      <FloatingActiveRidePill />
    </>
  );
}
