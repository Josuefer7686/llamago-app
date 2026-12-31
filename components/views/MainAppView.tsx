'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { BottomNavigation } from '@/components/shared/BottomNavigation';
import { PassengerHome } from '@/components/views/PassengerHome';
import { DriverHome } from '@/components/views/DriverHome';
import { ProfileView } from '@/components/views/ProfileView';
import { TripsView } from '@/components/views/TripsView';
import { MessagesView } from '@/components/views/MessagesView';
import { IncomeView } from '@/components/views/IncomeView';
import { DeliveryHome } from '@/components/delivery/DeliveryHome';
import { DriverDelivery } from '@/components/delivery/DriverDelivery';
import { IosMessageToast, ToastMessageData } from '@/components/shared/IosMessageToast';
import { IosDynamicIslandNotification } from '@/components/shared/IosDynamicIslandNotification';
import { IosLocationPermissionModal } from '@/components/modals/IosLocationPermissionModal';
import { useAutoLocation } from '@/hooks/useAutoLocation';
import { useWalletNotificationListener } from '@/hooks/useWalletNotificationListener';
import { apiService } from '@/services/apiService';
import { syncPush } from '@/services/pushClient';
import { hasPendingRestaurant } from '@/services/adClient';
import { DriverVerificationGate } from '@/components/driver/DriverVerificationGate';
import { NavigationScreen } from '@/components/nav/NavigationScreen';
import { RewardsHost } from '@/components/rewards/RewardsHost';
import { NoticeHost } from '@/components/notices/NoticeHost';
import { RewardsCenter } from '@/components/rewards/RewardsCenter';
import { RideCallHost } from '@/components/call/RideCallHost';
import { PermissionsDisclosureModal } from '@/components/modals/PermissionsDisclosureModal';
import { claimPendingRef } from '@/services/rewardsClient';
import { sendPresence } from '@/services/presenceClient';

function MainAppInner() {
  useEffect(() => { void syncPush(); }, []);
  const { role, activeTab, setActiveTab, activeTrip, assignedDriver, passengerState, driverState } = useAppStore();
  // Latido de presencia (el panel muestra cuántos hay en línea y a qué horas)
  const regionId = useAppStore((st) => st.regionId);
  useEffect(() => {
    if (!role) return;
    const beat = () => { if (!document.hidden) void sendPresence(role === 'DRIVER' ? 'DRIVER' : 'PASSENGER', regionId, useAppStore.getState().currentLocation); };
    beat();
    const t = setInterval(beat, 60_000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat); };
  }, [role, regionId]);
  // Pasajero que entró por el link de un conductor: queda como su invitado (si aún no viajó)
  useEffect(() => { if (role === 'PASSENGER') void claimPendingRef(); }, [role]);
  // Un aviso al celular de un restaurante abre directo Delivery
  useEffect(() => { if (hasPendingRestaurant()) setActiveTab('DELIVERY'); }, [setActiveTab]);
  const [activeToast, setActiveToast] = useState<ToastMessageData | null>(null);
  const { activeBanner, handleCloseBanner } = useWalletNotificationListener();
  const lastProcessedMsgId = useRef<string | null>(null);

  const activeTripRef = useRef(activeTrip);
  const assignedDriverRef = useRef(assignedDriver);
  const isInsideChat = 
    activeTab === 'MESSAGES' || 
    (role === 'PASSENGER' && passengerState === 'NEGOTIATING') || 
    (role === 'DRIVER' && driverState === 'NEGOTIATING');
  const isInsideChatRef = useRef(isInsideChat);

  useEffect(() => {
    activeTripRef.current = activeTrip;
    assignedDriverRef.current = assignedDriver;
    isInsideChatRef.current = isInsideChat;
  }, [activeTrip, assignedDriver, isInsideChat]);

  const handleCloseToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  // Auto-request real GPS location as soon as MainAppView loads
  const { isRequesting, locationError, locationErrorCode, showPermissionModal, requestLocation, closePermissionModal } = useAutoLocation();

  const rideId = activeTrip?.id;

  // Real-time listener for incoming messages to show iOS 18 Dynamic Island banner (stable subscription)
  useEffect(() => {
    if (!rideId) {
      lastProcessedMsgId.current = null;
      return;
    }

    const unsubscribe = apiService.subscribeToMessages(rideId, (messages) => {
      if (!messages || messages.length === 0) return;

      const latestMsg = messages[messages.length - 1];
      if (!latestMsg || !latestMsg.text) return;

      const isFromOtherUser = (role === 'PASSENGER' && latestMsg.sender === 'DRIVER') || (role === 'DRIVER' && latestMsg.sender === 'PASSENGER');

      if (isFromOtherUser && latestMsg.id !== lastProcessedMsgId.current) {
        lastProcessedMsgId.current = latestMsg.id;

        // If user is currently NOT inside any chat, show the floating iOS 18 banner
        if (!isInsideChatRef.current) {
          const currentTrip = activeTripRef.current;
          const currentDriver = assignedDriverRef.current;
          setActiveToast({
            id: latestMsg.id,
            senderName: role === 'PASSENGER' ? (currentDriver?.name || currentTrip?.driver?.name || 'Conductor LlamaGO') : (currentTrip?.passengerName || 'Pasajero LlamaGO'),
            senderAvatar: role === 'PASSENGER' ? (currentDriver?.avatar || undefined) : undefined,
            text: latestMsg.text,
            time: latestMsg.time || 'Ahora',
          });
        }
      }
    });

    return () => unsubscribe();
  }, [rideId, role]);

  const renderContent = () => {
    switch (activeTab) {
      case 'HOME':
        return role === 'PASSENGER' ? <PassengerHome /> : <DriverHome />;
      case 'DELIVERY':
        return role === 'PASSENGER' ? <DeliveryHome /> : <DriverDelivery />;
      case 'TRIPS':
        return <TripsView />;
      case 'MESSAGES':
        return <MessagesView />;
      case 'INCOME':
        return <IncomeView />;
      case 'PROFILE':
        return <ProfileView />;
      case 'REWARDS':
        return role === 'DRIVER' ? <RewardsCenter /> : <PassengerHome />;
      default:
        return role === 'PASSENGER' ? <PassengerHome /> : <DriverHome />;
    }
  };

  return (
    <div className="flex flex-col h-full w-full relative overflow-hidden bg-background">
      {/* Floating Top iOS Dynamic Island for Wallet & Real-time Alerts */}
      <IosDynamicIslandNotification
        banner={activeBanner}
        onClose={handleCloseBanner}
        onAction={() => setActiveTab('INCOME')}
      />

      {/* Floating iOS 18 Dynamic Island Message Toast Banner */}
      <IosMessageToast
        toast={!rideId || isInsideChat ? null : activeToast}
        onClose={handleCloseToast}
        onOpenChat={() => setActiveTab('MESSAGES')}
      />

      {/* Mandatory iOS 18 Location Permission Modal */}
      <IosLocationPermissionModal
        isOpen={showPermissionModal}
        onRequestPermission={requestLocation}
        isRequesting={isRequesting}
        errorMsg={locationError}
        errorCode={locationErrorCode}
        onSkip={closePermissionModal}
      />

      <div className="flex-1 w-full relative overflow-hidden">
        {renderContent()}
      </div>
      <BottomNavigation />
      <NavigationScreen />
      <RideCallHost />
      <PermissionsDisclosureModal />
      {role === 'DRIVER' && <RewardsHost />}
      {role === 'PASSENGER' && <NoticeHost />}
    </div>
  );
}


/** Los conductores entran a la app solo con identidad verificada. */
export function MainAppView() {
  const role = useAppStore((s) => s.role);
  const uid = useAppStore((s) => s.user?.id);
  const isLocalDevTester =
    process.env.NODE_ENV === 'development' &&
    uid === 'dev-tester-driver';
  return role === 'DRIVER' && !isLocalDevTester ? (
    <DriverVerificationGate>
      <MainAppInner />
    </DriverVerificationGate>
  ) : (
    <MainAppInner />
  );
}
