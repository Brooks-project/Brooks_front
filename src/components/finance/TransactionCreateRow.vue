<script setup lang="ts">
import { Check, X } from '@lucide/vue'
import CategoryPicker from '@/components/finance/CategoryPicker.vue'
import DecimalInput from '@/components/ui/DecimalInput.vue'
import type { BankLabel, Category, Section, TransactionDraft, TransactionType } from '@/types/finance'
import type { TransactionSortKey } from '@/types/table'

interface Props {
  bankLabels: BankLabel[]
  categories: Category[]
  form: TransactionDraft
  saving: boolean
  sections: Section[]
  visibleColumns: TransactionSortKey[]
}

const props = defineProps<Props>()

const emit = defineEmits<{
  cancel: []
  create: []
  'update:form': [form: TransactionDraft]
}>()

function updateForm<K extends keyof TransactionDraft>(field: K, value: TransactionDraft[K]) {
  emit('update:form', { ...props.form, [field]: value })
}

function numberOrNull(value: string) {
  return value === '' ? null : Number(value)
}
</script>

<template>
  <tr class="transaction-edit-row transaction-create-row">
    <td class="selection-column"></td>
    <template v-for="columnKey in visibleColumns" :key="`create-${columnKey}`">
      <td v-if="columnKey === 'date'"><input :value="form.date" required type="date" @input="updateForm('date', ($event.target as HTMLInputElement).value)"></td>
      <td v-else-if="columnKey === 'transaction_type'"><select :value="form.transaction_type" @change="updateForm('transaction_type', ($event.target as HTMLSelectElement).value as TransactionType)"><option value="income">Доход</option><option value="expense">Трата</option><option value="saving">Накопление</option></select></td>
      <td v-else-if="columnKey === 'section'"><select :value="form.section ?? ''" @change="updateForm('section', numberOrNull(($event.target as HTMLSelectElement).value))"><option value="">Не выбран</option><option v-for="section in sections" :key="section.id" :value="section.id">{{ section.name }}</option></select></td>
      <td v-else-if="columnKey === 'category'"><CategoryPicker :categories="categories" :model-value="form.category" :disabled="saving" hide-label floating-options @update:model-value="updateForm('category', $event)" /></td>
      <td v-else-if="columnKey === 'amount'"><DecimalInput :model-value="form.amount" select-on-focus group-thousands enter-next required :min="0.01" @update:model-value="updateForm('amount', $event)" /></td>
      <td v-else-if="columnKey === 'bank_label'"><select :value="form.bank_label ?? ''" @change="updateForm('bank_label', numberOrNull(($event.target as HTMLSelectElement).value))"><option value="">Не указан</option><option v-for="bankLabel in bankLabels" :key="bankLabel.id" :value="bankLabel.id">{{ bankLabel.name }}</option></select></td>
      <td v-else><input :value="form.description" placeholder="Описание" @input="updateForm('description', ($event.target as HTMLInputElement).value.trim())"></td>
    </template>
    <td>
      <div class="transaction-actions editing">
        <button class="icon-button" title="Сохранить" :disabled="saving" @click="emit('create')"><Check :size="16" /></button>
        <button class="icon-button transaction-cancel-button" title="Отмена" :disabled="saving" @click="emit('cancel')"><X :size="16" /></button>
      </div>
    </td>
  </tr>
</template>
