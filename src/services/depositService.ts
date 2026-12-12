import { piggybankApi } from '@/api'

export interface DepositPayload {
  name: string
  description: string
  brooks_bank_label_id: number
  initial_amount: string
  annual_rate_percent: string
  opened_on: string
  planned_end_on: string
}

export interface DepositDetails {
  days: number
  interest: string
  estimated_monthly_income: string
  total_at_end: string
  earned_interest_to_date: string
  monthly_earned_interest: { year: number; month: number; interest: string }[]
  estimated_interest_lost: string | null
}

export interface Deposit extends DepositPayload {
  id: number
  status: 'active' | 'overdue' | 'closed' | 'closed_early'
  closed_on: string | null
  details: DepositDetails
}

export interface DepositList {
  deposits: Deposit[]
  summary: {
    total_principal: string
    monthly_interest_estimate: string
    average_annual_rate_percent: string | null
  }
}

export function getDeposits(signal: AbortSignal) {
  return piggybankApi<DepositList>('/deposits/', { signal })
}

export function previewDeposit(payload: DepositPayload, signal: AbortSignal) {
  return piggybankApi<{ details: DepositDetails }>('/deposits/preview/', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  })
}

export function createDeposit(payload: DepositPayload) {
  return piggybankApi<Deposit>('/deposits/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function closeDeposit(id: number, confirm: boolean) {
  return piggybankApi<{ deleted: boolean; deposit: Deposit }>(`/deposits/${id}/close/`, {
    method: 'POST',
    body: JSON.stringify({ confirm }),
  })
}
