import {createClient} from '@supabase/supabase-js';

// Publishable key only. Authorization is enforced by database policies.
const projectUrl = 'https://rxvrcvibouvfmvucsehx.supabase.co';
const publishableKey = 'sb_publishable_zVO3tvPfmhEenM-MQl4hHg_EogWn-T_';

export const supabase = createClient(projectUrl, publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    flowType: 'implicit',
    detectSessionInUrl: (_, params) => params.type !== 'recovery' &&
      Boolean(params.access_token || params.error || params.error_code || params.error_description),
  },
});

export function createRecoveryClient() {
  return createClient(projectUrl, publishableKey, {
    auth: {
      storageKey: 'sonho-gestao-password-recovery',
      persistSession: false,
      autoRefreshToken: false,
      flowType: 'implicit',
      detectSessionInUrl: false,
    },
  });
}
export type Profile = {id:string; name:string; email:string; role:'administrador'|'vendedor'; active:boolean};
