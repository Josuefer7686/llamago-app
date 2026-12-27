'use client';

import { useAppStore } from '@/store/useAppStore';
import { haptics } from '@/utils/haptics';
import { Home, Clock, ClipboardList, MessageCircle, User, DollarSign, UtensilsCrossed, Trophy } from 'lucide-react';
import { useRewards } from '@/components/rewards/rewardsStore';
import { useDeliveryAlerts } from '@/hooks/useDeliveryAlerts';
import { motion } from 'motion/react';

export function BottomNavigation() {
  const { role, activeTab, setActiveTab } = useAppStore();
  const { active, openCount } = useDeliveryAlerts(true);
  const rewardsUnseen = useRewards((s) => s.unseen);
  const setUnseen = useRewards((s) => s.setUnseen);

  const passengerTabs = [
    { id: 'HOME', label: 'Inicio', icon: Home },
    { id: 'DELIVERY', label: 'Delivery', icon: UtensilsCrossed },
    { id: 'TRIPS', label: 'Viajes', icon: ClipboardList },
    { id: 'MESSAGES', label: 'Mensajes', icon: MessageCircle },
    { id: 'PROFILE', label: 'Mi cuenta', icon: User },
  ] as const;

  const driverTabs = [
    { id: 'HOME', label: 'Inicio', icon: Home },
    { id: 'DELIVERY', label: 'Pedidos', icon: UtensilsCrossed },
    { id: 'REWARDS', label: 'Premios', icon: Trophy },
    { id: 'TRIPS', label: 'Viajes', icon: Clock },
    { id: 'INCOME', label: 'Ingresos', icon: DollarSign },
    { id: 'PROFILE', label: 'Perfil', icon: User },
  ] as const;

  const tabs = role === 'PASSENGER' ? passengerTabs : driverTabs;

  return (
    <nav
      aria-label="Navegación principal"
      className="w-full relative shrink-0 border-t border-white/10 bg-[#0B0C09]/85 pb-safe pt-2 px-1 flex items-center justify-around z-40"
      style={{
        backdropFilter: 'blur(26px) saturate(180%)',
        WebkitBackdropFilter: 'blur(26px) saturate(180%)',
      }}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;

        return (
          <button
            key={tab.id}
            onClick={() => {
              haptics.selection();
              setActiveTab(tab.id as any);
              if (tab.id === 'REWARDS') setUnseen(false);
            }}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-14 relative group transition-transform active:scale-90 touch-manipulation ${tabs.length > 5 ? 'flex-1 min-w-0 px-0' : 'min-w-14 px-2'}`}
          >
            <span className="relative">
              <Icon
                className={`w-[22px] h-[22px] transition-colors ${isActive ? 'text-[#FFEB12]' : 'text-[#74746D] group-hover:text-white'}`}
              />
              {tab.id === 'REWARDS' && rewardsUnseen && !isActive && (
                <span className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-[#FFEB12] ring-2 ring-[#0B0C09]" aria-label="Premio nuevo" />
              )}
              {tab.id === 'DELIVERY' && (active || openCount > 0) && (
                <span className="absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#FFEB12] px-1 text-[10px] font-extrabold leading-none text-[#090A08] tabular-nums">
                  {openCount > 0 ? openCount : '•'}
                </span>
              )}
            </span>
            <span className={`${tabs.length > 5 ? 'text-[10.5px]' : 'text-[11px]'} truncate max-w-full transition-colors ${isActive ? 'font-extrabold text-[#FFEB12]' : 'font-medium text-[#74746D] group-hover:text-white'}`}>
              {tab.label}
            </span>
            {isActive && (
              <motion.div
                layoutId="active-tab-glow"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute top-0 w-7 h-[3px] rounded-full bg-[#FFEB12]"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
