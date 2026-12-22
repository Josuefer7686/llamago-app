import { redirect } from 'next/navigation';

/** Alias en plural para que /restaurantes y /restaurante abran el mismo portal. */
export default function RestaurantesRedirectPage() {
  redirect('/restaurante');
}
