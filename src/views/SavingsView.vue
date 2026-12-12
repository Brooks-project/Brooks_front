<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { CalendarDays, Landmark, Percent, Plus, Trash2, Wallet } from '@lucide/vue'
import { ApiError } from '@/api'
import { createDeposit, closeDeposit, getDeposits, previewDeposit } from '@/services/depositService'
import type { Deposit, DepositDetails, DepositList } from '@/services/depositService'
import { useFinanceStore } from '@/stores/finance'

const props = defineProps<{ refreshKey: number }>()
const emit = defineEmits<{ loading: [value: boolean] }>()
const finance = useFinanceStore()
const bankNames = computed(() => new Map(finance.bankLabels.map((bank) => [bank.id, bank.name])))
const data = ref<DepositList>()
const loadError = ref('')
const loading = ref(false)
const notice = ref('')
const form = ref<HTMLFormElement>()
const createDialog = ref<HTMLDialogElement>()
const closeDialog = ref<HTMLDialogElement>()
const formError = ref('')
const showInvalidFields = ref(false)
const closeError = ref('')
const pending = ref(false)
const preview = ref<DepositDetails>()
const previewError = ref('')
const previewLoading = ref(false)
const createOpen = ref(false)
const closing = ref<Deposit>()
const closePreview = ref<Deposit>()
const draft = reactive({
  name: '',
  description: '',
  brooks_bank_label_id: '' as number | '',
  initial_amount: '',
  annual_rate_percent: '0',
  opened_on: '',
  planned_end_on: '',
})

const missing = computed(() => showInvalidFields.value ? {
  name: !draft.name.trim(),
  bank: draft.brooks_bank_label_id === '',
  amount: !draft.initial_amount,
  rate: !draft.annual_rate_percent,
  openedOn: !draft.opened_on,
  plannedEndOn: !draft.planned_end_on,
} : null)

const statusLabels = {
  active: 'Активен',
  overdue: 'Срок истёк',
  closed: 'Закрыт',
  closed_early: 'Закрыт досрочно',
}

const integerFormat = new Intl.NumberFormat('ru-RU')
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'UTC' })
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' })

function money(value: string, withCurrency = true) {
  const [whole = '0', fraction = ''] = value.split('.')
  return `${integerFormat.format(BigInt(whole))},${fraction.padEnd(2, '0')}${withCurrency ? ' ₽' : ''}`
}

function rate(value: string) {
  return `${Number(value).toLocaleString('ru-RU')} %`
}

function date(value: string) {
  return dateFormat.format(new Date(value))
}

function month(year: number, index: number) {
  return monthFormat.format(new Date(year, index - 1))
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback
}

let listRequest: AbortController | undefined
let disposed = false

async function loadDeposits() {
  if (disposed) return
  listRequest?.abort()
  const request = new AbortController()
  listRequest = request
  loadError.value = ''
  loading.value = true
  emit('loading', true)
  try {
    const result = await getDeposits(request.signal)
    if (!Array.isArray(result?.deposits) || !result.summary) {
      throw new ApiError('Сервис накоплений вернул некорректный ответ.')
    }
    if (!request.signal.aborted) data.value = result
  } catch (error) {
    if (!request.signal.aborted) {
      loadError.value = errorMessage(error, 'Не удалось загрузить вклады.')
    }
  } finally {
    if (!request.signal.aborted) {
      loading.value = false
      emit('loading', false)
    }
  }
}

watch(() => props.refreshKey, loadDeposits, { immediate: true })
watch(draft, () => {
  formError.value = ''
})
watch([draft, createOpen, pending], (_, __, onCleanup) => {
  preview.value = undefined
  previewError.value = ''
  previewLoading.value = false
  if (!createOpen.value || pending.value || !form.value?.matches(':valid')) return

  const bankId = draft.brooks_bank_label_id
  const name = draft.name.trim()
  if (bankId === '' || !name) return

  const payload = { ...draft, name, brooks_bank_label_id: bankId }
  const request = new AbortController()
  previewLoading.value = true
  const timer = setTimeout(async () => {
    try {
      const { details } = await previewDeposit(payload, request.signal)
      if (!request.signal.aborted) preview.value = details
    } catch (error) {
      if (!request.signal.aborted) {
        previewError.value = errorMessage(error, 'Не удалось рассчитать доход.')
      }
    } finally {
      if (!request.signal.aborted) previewLoading.value = false
    }
  }, 400)
  onCleanup(() => {
    clearTimeout(timer)
    request.abort()
  })
}, { flush: 'post' })
onBeforeUnmount(() => {
  disposed = true
  listRequest?.abort()
  emit('loading', false)
})

async function openCreate() {
  if (pending.value) return
  Object.assign(draft, {
    name: '',
    description: '',
    brooks_bank_label_id: finance.bankLabels.length === 1 ? (finance.bankLabels[0]?.id ?? '') : '',
    initial_amount: '',
    annual_rate_percent: '0',
    opened_on: new Date().toLocaleDateString('sv-SE'),
    planned_end_on: '',
  })
  preview.value = undefined
  formError.value = ''
  showInvalidFields.value = false
  await nextTick()
  createDialog.value?.showModal()
  createOpen.value = Boolean(createDialog.value?.open)
}

function showFieldValidation(event: Event) {
  showInvalidFields.value = true
  const field = event.target
  if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return
  if (field.validity.valueMissing || field.validity.patternMismatch) event.preventDefault()
}

async function submitDeposit() {
  if (pending.value || !form.value?.reportValidity() || draft.brooks_bank_label_id === '') return
  const payload = {
    ...draft,
    name: draft.name.trim(),
    brooks_bank_label_id: draft.brooks_bank_label_id,
  }
  if (!payload.name) {
    formError.value = 'Введите название вклада.'
    return
  }
  pending.value = true
  formError.value = ''
  try {
    await createDeposit(payload)
    createDialog.value?.close()
    notice.value = ''
    await loadDeposits()
  } catch (error) {
    formError.value = errorMessage(error, 'Не удалось добавить вклад.')
  } finally {
    pending.value = false
  }
}

async function openClose(deposit: Deposit) {
  if (pending.value) return
  closing.value = deposit
  closePreview.value = undefined
  closeError.value = ''
  closeDialog.value?.showModal()
  await submitClose(false)
}

async function submitClose(confirm: boolean) {
  if (pending.value || !closing.value) return
  pending.value = true
  closeError.value = ''
  try {
    const result = await closeDeposit(closing.value.id, confirm)
    if (result.deleted) {
      closeDialog.value?.close()
      notice.value = ''
      if (data.value) data.value.deposits = data.value.deposits.filter((deposit) => deposit.id !== result.deposit.id)
      await loadDeposits()
    } else {
      closePreview.value = result.deposit
    }
  } catch (error) {
    closeError.value = errorMessage(error, confirm ? 'Не удалось закрыть вклад.' : 'Не удалось получить расчёт закрытия.')
  } finally {
    pending.value = false
  }
}

function preventCancelWhilePending(event: Event) {
  if (pending.value) event.preventDefault()
}
</script>

<template>
  <section class="savings">
    <div class="savings-heading">
      <h2>Банковские вклады</h2>
      <button class="primary-button add-deposit-button" type="button" aria-label="Добавить вклад" :disabled="pending" @click="openCreate">
        <Plus :size="18" aria-hidden="true" />
      </button>
    </div>

    <p v-if="notice" class="savings-notice" role="status">{{ notice }}</p>
    <div v-if="loadError" class="error-banner" role="alert">
      <span>{{ loadError }}</span>
      <button class="secondary-button" type="button" @click="loadDeposits">Повторить</button>
    </div>

    <div v-if="data" class="savings-overview">
      <dl class="savings-metrics" aria-label="Сводка по активным вкладам">
        <div>
          <dt><Wallet :size="18" aria-hidden="true" /> Сумма активных вкладов</dt>
          <dd>{{ money(data.summary.total_principal) }}</dd>
        </div>
        <div>
          <dt><CalendarDays :size="18" aria-hidden="true" /> Проценты за текущий месяц</dt>
          <dd>{{ money(data.summary.monthly_interest_estimate) }}</dd>
        </div>
        <div>
          <dt><Percent :size="18" aria-hidden="true" /> Средняя годовая ставка</dt>
          <dd>{{ data.summary.average_annual_rate_percent === null ? '—' : rate(data.summary.average_annual_rate_percent) }}</dd>
        </div>
      </dl>
    </div>

    <p v-if="loading && !data" role="status">Загружаем вклады…</p>
    <div v-else-if="data && !data.deposits.length" class="empty-state">
      <Landmark :size="28" aria-hidden="true" />
      <strong>Вкладов пока нет</strong>
      <span>Добавьте вклад, чтобы рассчитать доход и отслеживать проценты.</span>
    </div>

    <div v-if="data?.deposits.length" class="savings-list">
      <article
        v-for="deposit in data.deposits"
        :key="deposit.id"
        class="savings-card"
        :class="{ 'savings-card-overdue': deposit.status === 'overdue' }"
      >
        <header class="savings-card-header">
          <div class="savings-bank-icon">
            <Landmark :size="21" aria-hidden="true" />
          </div>
          <div class="savings-card-title">
            <h3>{{ deposit.name }}</h3>
            <p>{{ bankNames.get(deposit.brooks_bank_label_id) ?? 'Банк #' + deposit.brooks_bank_label_id }}</p>
          </div>
          <span class="savings-status" :class="deposit.status">{{ statusLabels[deposit.status] }}</span>
        </header>
        <dl class="savings-values">
          <div class="savings-principal"><dt>Сумма вклада</dt><dd>{{ money(deposit.initial_amount) }}</dd></div>
          <div><dt>Годовая ставка</dt><dd>{{ rate(deposit.annual_rate_percent) }}</dd></div>
          <div><dt>Начислено процентов</dt><dd>{{ money(deposit.details.earned_interest_to_date) }}</dd></div>
          <div><dt>Сумма к закрытию</dt><dd>{{ money(deposit.details.total_at_end) }}</dd></div>
        </dl>
        <p v-if="deposit.description" class="savings-description">{{ deposit.description }}</p>
        <div class="savings-card-footer">
          <div class="savings-card-date-row">
            <p class="savings-dates">
              <CalendarDays :size="16" aria-hidden="true" />
              <span class="savings-date-lines">
                <span>Открытие: <time :datetime="deposit.opened_on">{{ date(deposit.opened_on) }}</time></span>
                <span v-if="deposit.closed_on">Закрытие: <time :datetime="deposit.closed_on">{{ date(deposit.closed_on) }}</time></span>
                <span v-else>Плановое закрытие: <time :datetime="deposit.planned_end_on">{{ date(deposit.planned_end_on) }}</time></span>
              </span>
            </p>
            <button
              v-if="deposit.status === 'active' || deposit.status === 'overdue'"
              type="button"
              class="icon-button danger savings-close-button"
              aria-label="Закрыть вклад"
              title="Закрыть вклад"
              :disabled="pending"
              @click="openClose(deposit)"
            >
              <Trash2 :size="18" aria-hidden="true" />
            </button>
          </div>
          <details v-if="deposit.details.monthly_earned_interest.length" class="savings-months">
            <summary>Начисления по месяцам</summary>
            <dl>
              <div v-for="item in deposit.details.monthly_earned_interest" :key="`${item.year}-${item.month}`">
                <dt>{{ month(item.year, item.month) }}</dt><dd>{{ money(item.interest) }}</dd>
              </div>
            </dl>
          </details>
        </div>
      </article>
    </div>

    <dialog ref="createDialog" class="savings-dialog" aria-labelledby="create-deposit-title" @cancel="preventCancelWhilePending" @close="createOpen = false">
      <h2 id="create-deposit-title">Новый вклад</h2>
      <form
        ref="form"
        :class="{ 'show-invalid-fields': showInvalidFields }"
        @invalid.capture="showFieldValidation"
        @submit.prevent="submitDeposit"
      >
        <fieldset :disabled="pending">
          <label>
            Название
            <input v-model="draft.name" required pattern=".*\S.*" maxlength="200" autofocus :aria-describedby="missing?.name ? 'deposit-name-hint' : undefined">
            <span v-if="missing?.name" id="deposit-name-hint" class="savings-field-hint" aria-hidden="true">Введите название вклада.</span>
          </label>
          <label>Банк
            <select v-model="draft.brooks_bank_label_id" required :aria-describedby="missing?.bank ? 'deposit-bank-hint' : undefined">
              <option value="" disabled>Выберите банк</option>
              <option v-for="bank in finance.bankLabels" :key="bank.id" :value="bank.id">{{ bank.name }}</option>
            </select>
            <span v-if="missing?.bank" id="deposit-bank-hint" class="savings-field-hint" aria-hidden="true">Выберите банк.</span>
          </label>
          <p v-if="!finance.bankLabels.length" class="savings-wide">Понадобится банковский лейбл из справочника Brooks.</p>
          <div class="savings-amount-rate savings-wide">
            <label>
              Сумма
              <input
                :value="draft.initial_amount"
                inputmode="decimal"
                type="number"
                min="0.01"
                max="99999999999999.99"
                step="0.01"
                required
                :aria-describedby="missing?.amount ? 'deposit-amount-hint' : undefined"
                @input="draft.initial_amount = ($event.target as HTMLInputElement).value"
              >
              <span v-if="missing?.amount" id="deposit-amount-hint" class="savings-field-hint" aria-hidden="true">Введите сумму вклада.</span>
            </label>
            <div class="savings-rate-field">
              <label>
                Годовая ставка, %
                <input
                  :value="draft.annual_rate_percent"
                  inputmode="decimal"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  :aria-describedby="missing?.rate ? 'deposit-rate-hint' : undefined"
                  @input="draft.annual_rate_percent = ($event.target as HTMLInputElement).value"
                >
                <span v-if="missing?.rate" id="deposit-rate-hint" class="savings-field-hint" aria-hidden="true">Введите годовую ставку.</span>
              </label>
              <input
                :value="draft.annual_rate_percent || '0'"
                type="range"
                min="0"
                max="100"
                step="0.01"
                aria-label="Годовая ставка, %"
                @input="draft.annual_rate_percent = ($event.target as HTMLInputElement).value"
              >
            </div>
          </div>
          <label>
            Дата открытия
            <input v-model="draft.opened_on" type="date" required :aria-describedby="missing?.openedOn ? 'deposit-opened-on-hint' : undefined">
            <span v-if="missing?.openedOn" id="deposit-opened-on-hint" class="savings-field-hint" aria-hidden="true">Укажите дату открытия.</span>
          </label>
          <label>
            Дата окончания
            <input v-model="draft.planned_end_on" type="date" :min="draft.opened_on" required :aria-describedby="missing?.plannedEndOn ? 'deposit-planned-end-hint' : undefined">
            <span v-if="missing?.plannedEndOn" id="deposit-planned-end-hint" class="savings-field-hint" aria-hidden="true">Укажите дату окончания.</span>
          </label>
          <label class="savings-wide">Описание <textarea v-model="draft.description" rows="2"></textarea></label>
        </fieldset>
        <p v-if="formError" class="savings-error" role="alert">{{ formError }}</p>
        <p v-if="previewLoading" role="status">Рассчитываем доход…</p>
        <p v-else-if="previewError" class="savings-error" role="status">{{ previewError }}</p>
        <dl v-if="preview" class="savings-values" aria-label="Расчёт дохода">
          <div><dt>Срок, дней</dt><dd>{{ preview.days }}</dd></div>
          <div><dt>Проценты за срок</dt><dd>{{ money(preview.interest, false) }}</dd></div>
          <div><dt>Оценка дохода в месяц</dt><dd>{{ money(preview.estimated_monthly_income, false) }}</dd></div>
          <div><dt>Сумма к закрытию</dt><dd>{{ money(preview.total_at_end, false) }}</dd></div>
        </dl>
        <div class="savings-actions">
          <button type="button" class="secondary-button" :disabled="pending" @click="createDialog?.close()">Отмена</button>
          <button class="primary-button" :disabled="pending">Добавить вклад</button>
        </div>
        <p v-if="pending" role="status">Выполняем запрос…</p>
      </form>
    </dialog>

    <dialog ref="closeDialog" class="savings-dialog" aria-labelledby="close-deposit-title" @cancel="preventCancelWhilePending">
      <h2 id="close-deposit-title">Закрытие вклада</h2>
      <p>{{ closing?.name }}</p>
      <template v-if="closePreview">
        <dl class="savings-values" aria-label="Расчёт закрытия">
          <div v-if="closePreview.closed_on"><dt>Дата закрытия</dt><dd>{{ date(closePreview.closed_on) }}</dd></div>
          <div><dt>Начислено процентов</dt><dd>{{ money(closePreview.details.earned_interest_to_date) }}</dd></div>
          <div><dt>Сумма к закрытию</dt><dd>{{ money(closePreview.details.total_at_end) }}</dd></div>
          <div v-if="closePreview.details.estimated_interest_lost !== null">
            <dt>Оценка потерянных процентов</dt><dd>{{ money(closePreview.details.estimated_interest_lost) }}</dd>
          </div>
        </dl>
        <p>После подтверждения вклад будет удалён из списка.</p>
      </template>
      <p v-if="closeError" class="savings-error" role="alert">{{ closeError }}</p>
      <p v-if="pending" role="status">Выполняем запрос…</p>
      <div class="savings-actions">
        <button type="button" class="secondary-button" @click="closeDialog?.close()" :disabled="pending" autofocus>Отмена</button>
        <button v-if="closePreview" type="button" class="danger-button" :disabled="pending" @click="submitClose(true)">Закрыть и удалить</button>
        <button v-else-if="closeError" type="button" class="secondary-button" :disabled="pending" @click="submitClose(false)">Повторить расчёт</button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.savings, .savings-list { display: grid; gap: 16px; }
.savings-list { grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); }
.savings-heading { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; }
.add-deposit-button { width: 42px; padding: 0; }
.savings h2, .savings h3, .savings p, .savings dl, .savings dd { margin: 0; }
.savings h2 { font-size: 1.35rem; }
.savings h3 { font-size: 1.15rem; }
.savings-card-title p, .savings dt, .savings-dates, .savings-description { color: var(--muted); }
.savings-overview { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, max(360px, calc((100% - 16px) / 2))), 1fr)); gap: 16px; }
.savings-metrics, .savings-values { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 185px), 1fr)); gap: 12px; }
.savings-metrics, .savings-card { border: 1px solid var(--line); background: var(--surface); border-radius: 14px; padding: 18px; }
.savings-metrics dt, .savings-dates { display: flex; align-items: center; gap: 8px; }
.savings-dates { align-items: flex-start; }
.savings-date-lines { display: grid; gap: 4px; }
.savings-date-lines time { white-space: nowrap; }
.savings-metrics dt svg, .savings-dates svg { flex: none; }
.savings-metrics dt svg { color: var(--green); }
.savings-metrics dd { margin-top: 8px; font-size: clamp(1.15rem, 3vw, 1.65rem); font-weight: 700; overflow-wrap: anywhere; }
.savings-card { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.savings-card-header { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px; }
.savings-bank-icon {
  display: grid;
  place-items: center;
  flex: 0 0 42px;
  height: 42px;
  border-radius: 12px;
  background: var(--green-soft);
  color: var(--green);
}
.savings-card-title { flex: 1 1 120px; min-width: 0; overflow-wrap: anywhere; }
.savings-card-title p { margin-top: 3px; font-size: 0.875rem; }
.savings-description { white-space: pre-wrap; overflow-wrap: anywhere; }
.savings-status { padding: 4px 10px; border-radius: 999px; background: var(--line); font-size: 0.8rem; }
.savings-status.active, .savings-notice { background: var(--green-soft); color: var(--green); }
.savings-notice { padding: 10px 14px; border-radius: 8px; }
.savings-values { border-block: 1px solid var(--line); padding-block: 12px; }
.savings-values dt, .savings-dates, .savings-months { font-size: 0.9rem; }
.savings-values dd { margin-top: 3px; font-weight: 650; }
.savings-card .savings-values {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: end;
  gap: 14px 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: color-mix(in srgb, var(--green-soft) 45%, var(--surface));
  overflow-wrap: anywhere;
}
.savings-card .savings-values dt { font-size: 0.875rem; }
.savings-card .savings-values dd { margin-top: 4px; font-weight: 700; font-variant-numeric: tabular-nums; }
.savings-values .savings-principal dd { font-size: 1.25rem; }
.savings-card-footer { display: grid; gap: 12px; margin-top: auto; }
.savings-card-date-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 38px; }
@media (hover: hover) and (pointer: fine) {
  .savings-close-button { opacity: 0; pointer-events: none; }
  .savings-card:hover .savings-close-button, .savings-close-button:focus-visible { opacity: 1; pointer-events: auto; }
}
.savings-months summary { cursor: pointer; color: var(--green); width: fit-content; }
.savings-months dl { display: grid; gap: 4px; max-width: 360px; padding-top: 8px; }
.savings-months dl div { display: flex; justify-content: space-between; gap: 12px; }
.savings-card-overdue {
  background: color-mix(in srgb, var(--surface) 88%, var(--muted));
}
.savings-card-overdue .savings-values {
  background: color-mix(in srgb, var(--surface) 80%, var(--muted));
}
.savings-card-overdue .savings-bank-icon {
  background: var(--line);
  color: var(--muted);
}
.savings-card-overdue .savings-months summary { color: var(--muted); }
.savings-dialog { width: min(580px, calc(100% - 32px)); max-height: calc(100% - 32px); padding: 22px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: 14px; }
.savings-dialog::backdrop { background: rgb(0 0 0 / 55%); }
.savings-dialog h2, .savings-dialog > p, .savings-dialog > dl { margin-bottom: 14px; }
.savings-dialog form { display: grid; gap: 14px; }
.savings-dialog fieldset { display: grid; align-items: start; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; border: 0; padding: 0; margin: 0; min-width: 0; }
.savings-dialog label { display: grid; gap: 5px; font-weight: 600; }
.savings-dialog input, .savings-dialog select, .savings-dialog textarea { width: 100%; min-width: 0; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; font-weight: 400; }
.savings-amount-rate {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 12px;
}
.savings-amount-rate label {
  grid-row: 1 / span 2;
  grid-template-rows: subgrid;
}
.savings-amount-rate label:has(.savings-field-hint) {
  grid-row-end: span 3;
}
.savings-amount-rate > label {
  grid-column: 1;
}
.savings-rate-field > label {
  grid-column: 2;
}
.savings-amount-rate input[type="number"] {
  height: 40px;
}
.savings-rate-field {
  display: contents;
}
.savings-rate-field input[type="range"] {
  grid-column: 2;
  grid-row: 3;
  margin: 0;
  padding: 0;
  min-height: 24px;
  border: 0;
  accent-color: var(--green);
  cursor: pointer;
}
.savings-rate-field label:has(.savings-field-hint) + input[type="range"] {
  grid-row: 4;
}
.savings-dialog input[type="number"] {
  appearance: textfield;
}
.savings-dialog input[type="number"]::-webkit-inner-spin-button,
.savings-dialog input[type="number"]::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
.savings-wide { grid-column: 1 / -1; }
.savings-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.savings-error { color: var(--danger); }
.savings-field-hint {
  color: var(--danger);
  font-size: 0.8rem;
  font-weight: 400;
}
.show-invalid-fields :is(input, select):required:invalid {
  border-color: var(--danger);
}
@media (max-width: 500px) {
  .savings-dialog fieldset { grid-template-columns: 1fr; }
  .savings-dialog { padding: 16px; }
}
</style>
