import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { SupporterTier } from '../data/haveMyBack'

/** One printed name, as the public view exposes it: no email, phone or amount. */
export interface HaveMyBackSupporter {
  id: string
  player_id: string | null
  coach_id: string | null
  shirt_name: string
  supporter_tier: SupporterTier | null
  created_at: string
}

/**
 * Paid Have My Back supporters, from the `have_my_back_supporters` view.
 * Pass `enabled = false` to skip the request (the promotion is switched off).
 * Any error reads as "no supporters yet": the roster must never break over this.
 */
export function useHaveMyBackSupporters(enabled = true) {
  const [supporters, setSupporters] = useState<HaveMyBackSupporter[]>([])
  const [loading, setLoading] = useState(enabled)

  useEffect(() => {
    if (!enabled) {
      setSupporters([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    supabase
      .from('have_my_back_supporters')
      .select('id, player_id, coach_id, shirt_name, supporter_tier, created_at')
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) console.error('Have My Back supporters did not load:', error.message)
        setSupporters((data as HaveMyBackSupporter[] | null) ?? [])
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [enabled])

  const forPlayer = (playerId: string) => supporters.filter((s) => s.player_id === playerId)

  const forCoach = (coachId: string) => supporters.filter((s) => s.coach_id === coachId)

  return { supporters, forPlayer, forCoach, loading }
}
