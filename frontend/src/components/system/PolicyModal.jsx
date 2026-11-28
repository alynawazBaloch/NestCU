import React from 'react';
import { View, Text, StyleSheet, Modal, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';

export default function PolicyModal({ visible, type, onClose }) {
  const isPrivacy = type === 'privacy';
  const title = isPrivacy ? 'NestCU Privacy Policy' : 'NestCU Terms of Use';

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{title}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Feather name="x" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.lastUpdated}>Last Updated: October 2026 · COMSATS University Islamabad (Attock Campus)</Text>

          {isPrivacy ? (
            <View>
              <Text style={styles.sectionHeading}>1. Information We Collect</Text>
              <Text style={styles.paragraph}>
                NestCU collects your institutional email address (@cuiatk.edu.pk), student name, department, year of study, and profile information.
              </Text>
              
              <Text style={styles.sectionHeading}>2. Location Data During Rides</Text>
              <Text style={styles.paragraph}>
                When you offer a ride as a driver or track a ride as a confirmed passenger, NestCU accesses your foreground location to broadcast live progress and compute arrival estimates. Location sharing ceases as soon as the ride completes or cancels.
              </Text>

              <Text style={styles.sectionHeading}>3. Content & Marketplace Listings</Text>
              <Text style={styles.paragraph}>
                Photographs, descriptions, hostel details, textbooks, tech listings, and academic questions you post are public to verified COMSATS Attock students.
              </Text>

              <Text style={styles.sectionHeading}>4. Direct Messaging & Emergency SOS</Text>
              <Text style={styles.paragraph}>
                In-app chat messages are encrypted in transit. In emergency situations, triggering the Ride SOS alerts designated campus safety contacts and campus administrators with your active trip context.
              </Text>

              <Text style={styles.sectionHeading}>5. Account Deletion & Rights</Text>
              <Text style={styles.paragraph}>
                You have the full right to delete your account at any time via Settings → Danger Zone → Delete My Account. Deleting your account permanently deactivates your listings, messages, and profile.
              </Text>
            </View>
          ) : (
            <View>
              <Text style={styles.sectionHeading}>1. Acceptance of Terms</Text>
              <Text style={styles.paragraph}>
                By accessing or registering for NestCU, you agree to adhere to these Terms of Use and the student code of conduct of COMSATS University Islamabad (Attock Campus).
              </Text>

              <Text style={styles.sectionHeading}>2. Eligibility & Campus Verification</Text>
              <Text style={styles.paragraph}>
                NestCU is reserved exclusively for registered students, faculty, and authorized staff of CUI Attock. Impersonation, using non-institutional credentials without authorization, or spoofing identity is strictly prohibited.
              </Text>

              <Text style={styles.sectionHeading}>3. Ride Sharing Code of Conduct</Text>
              <Text style={styles.paragraph}>
                Drivers and passengers must treat one another with mutual respect and adhere to campus safety guidelines. NestCU does not operate as a commercial taxi service; it facilitates cost-splitting and student carpooling.
              </Text>

              <Text style={styles.sectionHeading}>4. Marketplace & Hostel Integrity</Text>
              <Text style={styles.paragraph}>
                All listed items (books, tech, hostels) must accurately represent their true condition. Posting fraudulent, stolen, or harmful goods or deceptive hostel prices will result in immediate suspension and disciplinary reporting.
              </Text>

              <Text style={styles.sectionHeading}>5. Content Moderation & Banning</Text>
              <Text style={styles.paragraph}>
                Campus administrators reserve the right to remove inappropriate content, moderate listings, and suspend or permanently ban accounts that violate university integrity.
              </Text>
            </View>
          )}

          <TouchableOpacity style={styles.agreeBtn} onPress={onClose}>
            <Text style={styles.agreeBtnText}>I Understand</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface
  },
  headerTitle: {
    ...typography.h3,
    fontWeight: '700',
    color: colors.text
  },
  closeBtn: {
    padding: spacing.xs
  },
  content: {
    padding: spacing.base,
    paddingBottom: spacing.xxl
  },
  lastUpdated: {
    ...typography.caption,
    color: colors.textTertiary,
    marginBottom: spacing.base
  },
  sectionHeading: {
    ...typography.h4,
    fontWeight: '700',
    color: colors.text,
    marginTop: spacing.md,
    marginBottom: spacing.xs
  },
  paragraph: {
    ...typography.body,
    color: colors.textSecondary,
    lineHeight: 22,
    marginBottom: spacing.sm
  },
  agreeBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: radii.md,
    alignItems: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.base
  },
  agreeBtnText: {
    ...typography.button,
    color: '#fff',
    fontWeight: '700'
  }
});
