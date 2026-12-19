import type { TranslationMap } from "@027apps/i18n/types.js";
import { FINANCES_FAILURE_KEYS } from "@/lib/finances-errors";
import type { Translator } from "@/lib/app/types";
import type { FinancesClassificationLabels } from "@/lib/app/finances-format";
import type { FinanzaAttributeFilterField } from "@/lib/app/finances-filters";

export interface FinancesTabLabels {
  navigation: string;
  movements: string;
  report: string;
  recurring: string;
  budgets: string;
  bankAccounts: string;
  members: string;
}

export interface FinancesFilterOption {
  value: string;
  label: string;
}

export interface FinancesFilterLabels {
  filters: string;
  title: string;
  apply: string;
  clear: string;
  close: string;
  removeFilter: string;
  from: string;
  to: string;
  concept: string;
  searchConcept: string;
  dateRange: string;
  selectDateRange: string;
  clearDates: string;
  previousMonth: string;
  nextMonth: string;
  categories: string;
  selectAll: string;
  envelope: string;
  noEnvelope: string;
  any: string;
  last12Months: string;
  fields: Record<FinanzaAttributeFilterField, string>;
  options: Record<FinanzaAttributeFilterField, FinancesFilterOption[]>;
}

export interface FinancesImportLabels {
  importStatement: string;
  uploadIntro: string;
  saveAndExit: string;
  cancelImport: string;
  cancelImportConfirm: string;
  importDestination: string;
  account: string;
  bankAccount: string;
  noBankAccounts: string;
  newBankAccountOption: string;
  statementFile: string;
  selectedFile: string;
  noStatementYet: string;
  extract: string;
  extracting: string;
  extractingBatch: string;
  extractingHint: string;
  noAccountsYet: string;
  goToAccounts: string;
  viewerCannotImport: string;
  fileTooLarge: string;
  fileConstraints: string;
  memoryWarningTitle: string;
  memoryWarningBody: string;
  reviewTitle: string;
  statementChecksum: string;
  statementNotAddUp: string;
  statementCannotVerify: string;
  statementMismatchBody: string;
  statementCannotVerifyBody: string;
  check: string;
  statementSays: string;
  sumGives: string;
  difference: string;
  balanceChange: string;
  moneyIn: string;
  moneyOut: string;
  acknowledgeDifference: string;
  acknowledgeUnverifiable: string;
  filtersNote: string;
  noRowsMatch: string;
  include: string;
  includeConcept: string;
  movements: string;
  edit: string;
  collapse: string;
  drop: string;
  dropOne: string;
  learnRule: string;
  variableConcept: string;
  markVariable: string;
  rememberCategory: string;
  identicalWarning: string;
  high: string;
  medium: string;
  low: string;
  modelEstimate: string;
  selectAtLeastOne: string;
  missingCategories: string;
  missingAttributes: string;
  ackMissing: string;
  stepBlockers: string;
  stepConfirm: string;
  stepBlockers3: string;
  stepConfirm3: string;
  stepIndividual3: string;
  blockingIssues: string;
  blockingRows: string;
  blockingConcepts: string;
  rowsToConfirm: string;
  conceptsToConfirm: string;
  concepts: string;
  concept: string;
  total: string;
  out: string;
  in: string;
  individualMovements: string;
  seeMovements: string;
  applyClassificationToAll: string;
  resolveIndividually: string;
  mixedProposal: string;
  doNotRemember: string;
  existingRule: string;
  willBeLearned: string;
  reviewByConcept: string;
  individualRuleNote: string;
  continueToIndividual: string;
  pendingFilter: string;
  allFilter: string;
  resolveIndividualBeforeConfirm: string;
  missingCategoryLabel: string;
  missingAttributesLabel: string;
  individualMovementsReviewed: string
  noRowsToConfirm: string;
  alreadyImportedSkipped: string;
  alreadyImportedAll: string;
  continueToConfirmation: string;
  blockedNotice: string;
  noBlockers: string;
  back: string;
  confirmationSummary: string;
  movementsToCreate: string;
  rowsOmitted: string;
  rulesToLearn: string;
  identicalRows: string;
  newRows: string;
  matchedRuleRows: string;
  acknowledged: string;
  warnings: string;
  confidenceBreakdown: string;
  warningFallback: string;
  warningFallbackNotice: string;
  warningRowsSkipped: string;
  warningAmbiguousDate: string;
  warningAmbiguousAmount: string;
  warningAiRowsDropped: string;
  checksumOk: string;
  period: string;
  currency: string;
  confidence: string;
  selectedOfTotal: string;
  discardReview: string;
  confirmImport: string;
  confirming: string;
  importComplete: string;
  createdCount: string;
  created: string;
  skipped: string;
  skippedRows: string;
  noRowsSkipped: string;
  alreadyImported: string;
  viewMovements: string;
  importAnother: string;
  cancel: string;
  close: string;
  saveChanges: string;
  budgetAlerts: string;
  budgetAlertsNote: string;
  viewMonthlyBudgets: string;
  budgetAlertLine: string;
  budgetOnTrack: string;
  budgetWarning: string;
  budgetExceeded: string;
  classification: FinancesClassificationLabels;
  filters: FinancesFilterLabels;
}

export interface FinancesBulkLabels {
  action: string;
  actionAria: string;
  title: string;
  stepChanges: string;
  stepPreview: string;
  intro: string;
  leaveUnchanged: string;
  chooseAtLeastOne: string;
  chooseGroup: string;
  preview: string;
  previewing: string;
  back: string;
  cancel: string;
  apply: string;
  applying: string;
  willUpdate: string;
  noMatches: string;
  showing: string;
  learnRule: string;
  learnRuleHint: string;
  learnRuleMultiple: string;
  updatedCount: string;
  ruleUpdated: string;
}

export interface FinancesMovementsLabels {
  edit: string;
  close: string;
  cancel: string;
  saveChanges: string;
  saving: string;
  correctMovement: string;
  correctionNote: string;
  noMovements: string;
  viewerReadOnly: string;
  classification: FinancesClassificationLabels;
  bulk: FinancesBulkLabels;
}

export interface FinancesReportLabels {
  personalSpend: string;
  personalNote: string;
  income: string;
  transfers: string;
  savings: string;
  work: string;
  byEnvelope: string;
  envelopeHint: string;
  byCategory: string;
  byBeneficiary: string;
  byCostType: string;
  byNature: string;
  byRecurring: string;
  byReimbursable: string;
  yearlyByEnvelope: string;
  monthlyTrend: string;
  monthlyTrendNote: string;
  month: string;
  viewMonthlyData: string;
  clearSelection: string;
  monthTapHint: string;
  amountAxis: string;
  workBlock: string;
  reimbursableYes: string;
  reimbursablePending: string;
  reimbursableNo: string;
  refunds: string;
  total: string;
  noMovements: string;
  noEnvelope: string;
  notSet: string;
  backToReport: string;
  backToCategory: string;
  subcategories: string;
  share: string;
  movementCount: string;
  beneficiaryOption: Record<string, string>;
  costTypeOption: Record<string, string>;
  natureOption: Record<string, string>;
  recurringOption: Record<string, string>;
  reimbursableOption: Record<string, string>;
}

export interface FinancesHomeLabels {
  account: string;
  newAccount: string;
  createAccount: string;
  name: string;
  currency: string;
  create: string;
  cancel: string;
  failed: string;
  maintenance: string;
  rateLimited: string;
  forbidden: string;
  bankAccounts: string;
  bankAccount: string;
  addBankAccount: string;
  noBankAccounts: string;
  institution: string;
  kind: string;
  checking: string;
  savings: string;
  card: string;
  cash: string;
  ibanLast4: string;
  recentImports: string;
  noImports: string;
  created: string;
  skipped: string;
  checksumOk: string;
  checksumAck: string;
  checksumUnverifiable: string;
  sourceAi: string;
  sourceParser: string;
  members: string;
  inviteMember: string;
  email: string;
  role: string;
  owner: string;
  member: string;
  viewer: string;
  saveRole: string;
  remove: string;
  leave: string;
  leaveAccount: string;
  you: string;
  genericInvite: string;
  lastOwner: string;
  orphanedNotice: string;
  noAccounts: string;
  noAccountsHint: string;
  membersReadOnly: string;
  roleSaved: string;
  bankAccountCreated: string;
  accountCreated: string;
  bankAccountExists: string;
  currencyMismatch: string;
  clearImportedData: string;
  clearImportedDataBody: string;
  clearImportedDataConfirmLabel: string;
  clearImportedDataSuccess: string;
  clearing: string;
  confirmationMismatch: string;
  statementReminder: string;
  movements: string;
  report: string;
}

export function financesClassificationLabels(tr: Translator): FinancesClassificationLabels {
  return {
    category: tr("Category"),
    envelope: tr("Envelope"),
    beneficiary: tr("Beneficiary"),
    reimbursable: tr("Reimbursable"),
    nature: tr("Nature"),
    recurring: tr("Recurring"),
    costType: tr("Cost type"),
    uncategorised: tr("Uncategorised"),
    noCategory: tr("No category"),
    noEnvelope: tr("No envelope"),
    envelopeHint: tr(
      "Envelopes are optional budget pots for a goal (holidays, Christmas). Assign a movement to one during review or with a rule; the report groups spending and yearly cost by envelope.",
    ),
    notSet: tr("Not set"),
    categorySearch: tr("Search category…"),
    categorySearchEmpty: tr("No results."),
    clearSearch: tr("Clear search"),
    subscriptionHint: tr("A subscription is always recurring and fixed cost."),
    recurringSubscription: tr("Yes (subscription)"),
    fixedSubscription: tr("Fixed (subscription)"),
    natureOption: {
      one_off: tr("Regular expense"),
      subscription: tr("Subscription"),
      refund: tr("Refund"),
      fee: tr("Fee"),
      transfer: tr("Transfer"),
    },
    recurringOption: { yes: tr("Yes"), no: tr("No") },
    costTypeOption: { fixed: tr("Fixed"), variable: tr("Variable") },
    beneficiaryOption: {
      me: tr("Me"),
      partner: tr("Partner"),
      children: tr("Children"),
      household: tr("Household"),
      others: tr("Others"),
    },
    reimbursableOption: {
      yes: tr("Yes"),
      no: tr("No"),
      pending: tr("Pending"),
    },
  };
}

export function financesTabLabels(tr: Translator): FinancesTabLabels {
  return {
    navigation: tr("Finances sections"),
    movements: tr("Movements"),
    report: tr("Report"),
    recurring: tr("Recurring"),
    budgets: tr("Budgets"),
    bankAccounts: tr("Bank accounts"),
    members: tr("Members"),
  };
}

export function financesFilterLabels(tr: Translator): FinancesFilterLabels {
  const natureOption: FinancesFilterOption[] = [
    { value: "one_off", label: tr("Regular expense") },
    { value: "subscription", label: tr("Subscription") },
    { value: "refund", label: tr("Refund") },
    { value: "fee", label: tr("Fee") },
    { value: "transfer", label: tr("Transfer") },
  ];
  const recurringOption: FinancesFilterOption[] = [
    { value: "yes", label: tr("Yes") },
    { value: "no", label: tr("No") },
  ];
  const costTypeOption: FinancesFilterOption[] = [
    { value: "fixed", label: tr("Fixed") },
    { value: "variable", label: tr("Variable") },
  ];
  const beneficiaryOption: FinancesFilterOption[] = [
    { value: "me", label: tr("Me") },
    { value: "partner", label: tr("Partner") },
    { value: "children", label: tr("Children") },
    { value: "household", label: tr("Household") },
    { value: "others", label: tr("Others") },
  ];
  const reimbursableOption: FinancesFilterOption[] = [
    { value: "yes", label: tr("Yes") },
    { value: "no", label: tr("No") },
    { value: "pending", label: tr("Pending") },
  ];
  return {
    filters: tr("Filters"),
    title: tr("Filters"),
    apply: tr("Apply"),
    clear: tr("Clear"),
    close: tr("Close"),
    removeFilter: tr("Remove {filter}"),
    from: tr("From"),
    to: tr("To"),
    concept: tr("Concept"),
    searchConcept: tr("Search by concept"),
    dateRange: tr("Date range"),
    selectDateRange: tr("Select date range"),
    clearDates: tr("Clear dates"),
    previousMonth: tr("Previous month"),
    nextMonth: tr("Next month"),
    categories: tr("Categories"),
    selectAll: tr("Select all"),
    envelope: tr("Envelope"),
    noEnvelope: tr("No envelope"),
    any: tr("Any"),
    last12Months: tr("Last 12 months"),
    fields: {
      nature: tr("Nature"),
      recurring: tr("Recurring"),
      cost_type: tr("Cost type"),
      beneficiary: tr("Beneficiary"),
      reimbursable: tr("Reimbursable"),
    },
    options: {
      nature: natureOption,
      recurring: recurringOption,
      cost_type: costTypeOption,
      beneficiary: beneficiaryOption,
      reimbursable: reimbursableOption,
    },
  };
}

export function financesImportLabels(tr: Translator): FinancesImportLabels {
  return {
    importStatement: tr("Import a statement"),
    uploadIntro: tr("Upload a PDF, CSV or XLSX statement. The file is read in the request and never stored."),
    saveAndExit: tr("Save and exit"),
    cancelImport: tr("Cancel import"),
    cancelImportConfirm: tr("Cancel this import? Saved progress will be lost."),
    importDestination: tr("Import destination"),
    account: tr("Group"),
    bankAccount: tr("Bank account"),
    noBankAccounts: tr("No bank accounts"),
    newBankAccountOption: tr("+ New bank account"),
    statementFile: tr("Statement file"),
    selectedFile: tr("Selected file: {name}"),
    noStatementYet: tr("No statement uploaded yet."),
    extract: tr("Analyze statement"),
    extracting: tr("Analyzing statement…"),
    extractingBatch: tr("Interpreting batch {current} of {total}"),
    extractingHint: tr("AI is reading the statement and classifying the movements. It may take a minute or two; you can lock your phone and it will keep running."),
    noAccountsYet: tr("There are no groups yet. Create a group and a bank account first."),
    goToAccounts: tr("Go to groups"),
    viewerCannotImport: tr("A viewer can read this group but cannot import statements."),
    fileTooLarge: tr("The file is over 4 MB. Split it by month or export it as CSV."),
    fileConstraints: tr("Up to 4 MB and 60 pages."),
    memoryWarningTitle: tr("This review is saved on this device."),
    memoryWarningBody: tr(
      "You can leave and come back to Import within 24 hours to continue. Confirming or discarding deletes it.",
    ),
    reviewTitle: tr("Review statement"),
    statementChecksum: tr("Statement check"),
    statementNotAddUp: tr("Does not add up"),
    statementCannotVerify: tr("Cannot be checked"),
    statementMismatchBody: tr("The balances or totals declared by the bank differ from the extracted rows."),
    statementCannotVerifyBody: tr("The bank gives no balances or totals to compare with the sum."),
    check: tr("Check"),
    statementSays: tr("Statement says"),
    sumGives: tr("The sum gives"),
    difference: tr("Difference"),
    balanceChange: tr("Balance change"),
    moneyIn: tr("Money in"),
    moneyOut: tr("Money out"),
    acknowledgeDifference: tr("I have reviewed the difference"),
    acknowledgeUnverifiable: tr("The bank does not allow verification"),
    filtersNote: tr("Filters only hide rows: Confirm imports every selected row."),
    noRowsMatch: tr("No rows match this filter."),
    include: tr("Include"),
    includeConcept: tr("Include {concept}"),
    movements: tr("Movements"),
    edit: tr("Edit"),
    collapse: tr("Collapse"),
    drop: tr("Drop"),
    dropOne: tr("Drop one"),
    learnRule: tr("Learn rule"),
    variableConcept: tr("Variable category: it will not be remembered"),
    markVariable: tr("Mark as variable category"),
    rememberCategory: tr("This concept is always this category (remember it)"),
    identicalWarning: tr("Two identical movements in this extract, are they correct?"),
    high: tr("High"),
    medium: tr("Medium"),
    low: tr("Low"),
    modelEstimate: tr("Model estimate: {value}%"),
    selectAtLeastOne: tr("Select at least one row to import."),
    missingCategories: tr("{count} selected rows have no category."),
    missingAttributes: tr("{count} selected rows are missing attributes."),
    ackMissing: tr("Review the statement check before confirming."),
    stepBlockers: tr("Step 1 of 2 · Blocking issues"),
    stepConfirm: tr("Step 2 of 2 · Confirmations"),
    stepBlockers3: tr("Step 1 of 3 · Blocking issues"),
    stepConfirm3: tr("Step 2 of 3 · Confirmations"),
    stepIndividual3: tr("Step 3 of 3 · Individual movements"),
    blockingIssues: tr("Blocking issues"),
    blockingRows: tr("Blocking rows"),
    blockingConcepts: tr("Blocking concepts"),
    rowsToConfirm: tr("Rows to confirm"),
    conceptsToConfirm: tr("Concepts to confirm"),
    concepts: tr("Concepts"),
    concept: tr("Concept"),
    total: tr("Total"),
    out: tr("Out"),
    in: tr("In"),
    individualMovements: tr("Individual movements"),
    seeMovements: tr("See movements"),
    applyClassificationToAll: tr("Apply this classification to all"),
    resolveIndividually: tr("Resolve individually"),
    mixedProposal: tr("Mixed proposals: apply one classification to all or resolve them individually."),
    doNotRemember: tr("Do not remember"),
    existingRule: tr("Existing rule"),
    willBeLearned: tr("Will be learned"),
    reviewByConcept: tr("Review by concept"),
    individualRuleNote: tr("Movements reviewed individually do not learn a rule."),
    continueToIndividual: tr("Continue to individual movements"),
    pendingFilter: tr("Pending ({count})"),
    allFilter: tr("All ({count})"),
    resolveIndividualBeforeConfirm: tr("Resolve these movements individually before confirming."),
    missingCategoryLabel: tr("Missing category"),
    missingAttributesLabel: tr("Missing attributes"),
    individualMovementsReviewed: tr("Movements reviewed individually"),
    noRowsToConfirm: tr("No rows to confirm."),
    alreadyImportedSkipped: tr("Skipped {count} movements that were already imported."),
    alreadyImportedAll: tr("This statement was already imported: its {count} movements already exist."),
    continueToConfirmation: tr("Continue to confirmation"),
    blockedNotice: tr("Resolve the blocking issues before confirming."),
    noBlockers: tr("No blocking issues remain."),
    back: tr("Back"),
    confirmationSummary: tr("Confirmation summary"),
    movementsToCreate: tr("Movements to create"),
    rowsOmitted: tr("Rows omitted"),
    rulesToLearn: tr("Rules to learn or update"),
    identicalRows: tr("Identical rows"),
    newRows: tr("New rows"),
    matchedRuleRows: tr("Matched to an existing rule"),
    acknowledged: tr("Reviewed"),
    warnings: tr("Warnings"),
    confidenceBreakdown: tr("{high} high · {medium} medium · {low} low"),
    warningFallback: tr("The AI could not interpret the statement; the deterministic parser was used instead."),
    warningFallbackNotice: tr(
      "The AI could not interpret the statement; the basic parser was used instead, so categories may be missing.",
    ),
    warningRowsSkipped: tr("Some rows could not be read and were skipped."),
    warningAmbiguousDate: tr("The date format was ambiguous."),
    warningAmbiguousAmount: tr("The amount format was ambiguous."),
    warningAiRowsDropped: tr("The AI returned {count} rows that could not be used and were dropped."),
    checksumOk: tr("Adds up"),
    period: tr("Period"),
    currency: tr("Currency"),
    confidence: tr("Confidence"),
    selectedOfTotal: tr("{selected} of {total} selected"),
    discardReview: tr("Discard review"),
    confirmImport: tr("Confirm import"),
    confirming: tr("Confirming…"),
    importComplete: tr("Import complete"),
    createdCount: tr("Created {count} movements."),
    created: tr("Created"),
    skipped: tr("Skipped"),
    skippedRows: tr("Skipped rows"),
    noRowsSkipped: tr("No rows were skipped."),
    alreadyImported: tr("Already imported"),
    viewMovements: tr("View movements"),
    importAnother: tr("Import another statement"),
    cancel: tr("Cancel"),
    close: tr("Close"),
    saveChanges: tr("Save changes"),
    budgetAlerts: tr("Budget alerts"),
    budgetAlertsNote: tr("The import pushed these budgets to a warning or over their limit."),
    viewMonthlyBudgets: tr("View monthly budgets"),
    budgetAlertLine: tr("{group}: {percent}% ({status})"),
    budgetOnTrack: tr("On track"),
    budgetWarning: tr("Warning"),
    budgetExceeded: tr("Exceeded"),
    classification: financesClassificationLabels(tr),
    filters: financesFilterLabels(tr),
  };
}

export function financesBulkLabels(tr: Translator): FinancesBulkLabels {
  return {
    action: tr("Bulk action"),
    actionAria: tr("Apply changes to filtered movements"),
    title: tr("Bulk reclassification"),
    stepChanges: tr("Step 1 of 2 · Choose changes"),
    stepPreview: tr("Step 2 of 2 · Preview"),
    intro: tr("Apply this classification only to the movements matching the current filters. Fields you leave unchanged keep their value."),
    leaveUnchanged: tr("Leave unchanged"),
    chooseAtLeastOne: tr("Choose at least one field to change."),
    chooseGroup: tr("Choose a group to update."),
    preview: tr("Preview changes"),
    previewing: tr("Loading preview…"),
    back: tr("Back"),
    cancel: tr("Cancel"),
    apply: tr("Apply to {count} movements"),
    applying: tr("Applying…"),
    willUpdate: tr("{count} movements will be updated"),
    noMatches: tr("No movements match these filters."),
    showing: tr("Showing {shown} of {total}"),
    learnRule: tr("Also update this merchant's rule"),
    learnRuleHint: tr("The rule will apply to all movements with this concept and future imports."),
    learnRuleMultiple: tr("The filtered movements have several concepts; narrow the filter to one merchant to update its rule"),
    updatedCount: tr("{count} movements updated."),
    ruleUpdated: tr("The rule was updated."),
  };
}

export function financesMovementsLabels(tr: Translator): FinancesMovementsLabels {
  return {
    edit: tr("Edit"),
    close: tr("Close"),
    cancel: tr("Cancel"),
    saveChanges: tr("Save changes"),
    saving: tr("Saving…"),
    correctMovement: tr("Correct movement"),
    correctionNote: tr("Only the category, attributes and envelope change. The correction is recorded."),
    noMovements: tr("No confirmed movements yet."),
    viewerReadOnly: tr("A viewer can read this group but cannot correct movements."),
    classification: financesClassificationLabels(tr),
    bulk: financesBulkLabels(tr),
  };
}

export function financesReportLabels(tr: Translator): FinancesReportLabels {
  const classification = financesClassificationLabels(tr);
  return {
    personalSpend: tr("Personal spend"),
    personalNote: tr("Excludes internal transfers, work spending and savings."),
    income: tr("Income"),
    transfers: tr("Transfers"),
    savings: tr("Savings"),
    work: tr("Work"),
    byEnvelope: tr("Spend per envelope"),
    envelopeHint: classification.envelopeHint,
    byCategory: tr("Spend per category"),
    byBeneficiary: tr("Spend per beneficiary"),
    byCostType: tr("Spending by cost type"),
    byNature: tr("Spending by nature"),
    byRecurring: tr("Spending by recurrence"),
    byReimbursable: tr("Spending by reimbursable"),
    yearlyByEnvelope: tr("Yearly cost per envelope"),
    monthlyTrend: tr("Monthly trend"),
    monthlyTrendNote: tr("Personal spending per month, stacked by category group."),
    month: tr("Month"),
    viewMonthlyData: tr("View monthly data"),
    clearSelection: tr("Clear selection"),
    monthTapHint: tr("Tap a month to see its amount."),
    amountAxis: tr("Amount axis"),
    workBlock: tr("Work block"),
    reimbursableYes: tr("Reimbursable advance"),
    reimbursablePending: tr("Pending reimbursement"),
    reimbursableNo: tr("Work cost"),
    refunds: tr("Refunds received"),
    total: tr("Total"),
    noMovements: tr("No movements in this period."),
    noEnvelope: tr("No envelope"),
    notSet: classification.notSet,
    backToReport: tr("Back to report"),
    // Template resolved per leaf parent group in the view.
    backToCategory: tr("Back to {category}"),
    subcategories: tr("Subcategories"),
    share: tr("Share"),
    movementCount: tr("{count} movements"),
    beneficiaryOption: classification.beneficiaryOption,
    costTypeOption: classification.costTypeOption,
    natureOption: classification.natureOption,
    recurringOption: classification.recurringOption,
    reimbursableOption: classification.reimbursableOption,
  };
}

export function financesHomeLabels(tr: Translator): FinancesHomeLabels {
  return {
    account: tr("Group"),
    newAccount: tr("New group"),
    createAccount: tr("Create group"),
    name: tr("Name"),
    currency: tr("Currency"),
    create: tr("Create"),
    cancel: tr("Cancel"),
    failed: tr("Something went wrong. Try again."),
    maintenance: tr("Maintenance mode is on: writes are blocked until it is turned off."),
    rateLimited: tr("Too many requests. Wait a moment and try again."),
    forbidden: tr("You do not have permission to do that."),
    bankAccounts: tr("Bank accounts"),
    bankAccount: tr("Bank account"),
    addBankAccount: tr("Add bank account"),
    noBankAccounts: tr("No bank accounts yet."),
    institution: tr("Bank"),
    kind: tr("Type"),
    checking: tr("Checking"),
    savings: tr("Savings"),
    card: tr("Card"),
    cash: tr("Cash"),
    ibanLast4: tr("IBAN last 4"),
    recentImports: tr("Recent imports"),
    noImports: tr("No imports yet."),
    created: tr("Created"),
    skipped: tr("Skipped"),
    checksumOk: tr("Adds up"),
    checksumAck: tr("Reviewed"),
    checksumUnverifiable: tr("Cannot be checked"),
    sourceAi: tr("PDF · AI"),
    sourceParser: tr("CSV / XLSX"),
    members: tr("Members"),
    inviteMember: tr("Add member"),
    email: tr("Email"),
    role: tr("Role"),
    owner: tr("Owner"),
    member: tr("Member"),
    viewer: tr("Viewer"),
    saveRole: tr("Save role"),
    remove: tr("Remove"),
    leave: tr("Leave"),
    leaveAccount: tr("Leave group"),
    you: tr("You"),
    genericInvite: tr("If that person has an account, they are now a member."),
    lastOwner: tr("A group must keep at least one owner. Make another member an owner first."),
    orphanedNotice: tr("This group has no active owner. It is read-only until an administrator assigns one."),
    noAccounts: tr("No groups yet."),
    noAccountsHint: tr("Create the first group to start importing statements."),
    membersReadOnly: tr("Only an owner can manage members."),
    roleSaved: tr("Role updated."),
    bankAccountCreated: tr("Bank account created."),
    accountCreated: tr("Group created."),
    bankAccountExists: tr("A bank account with that name already exists."),
    currencyMismatch: tr("The currency does not match the group."),
    clearImportedData: tr("Clear imported data"),
    clearImportedDataBody: tr(
      "This permanently deletes all movements and import history of {name}, including movements linked to rules and their audit decisions. The group, members, bank accounts, envelopes, rules and settings are kept.",
    ),
    clearImportedDataConfirmLabel: tr("Type {name} to confirm"),
    clearImportedDataSuccess: tr(
      "Imported data cleared: {movements} movements and {imports} imports deleted.",
    ),
    clearing: tr("Clearing…"),
    confirmationMismatch: tr("The group name does not match."),
    statementReminder: tr("Missing statement reminder"),
    movements: tr("Movements"),
    report: tr("Report"),
  };
}

/** Translations only for the failure sentences the client maps. */
export function financesFailureMessages(tr: Translator): TranslationMap {
  return Object.fromEntries(FINANCES_FAILURE_KEYS.map((key) => [key, tr(key)]));
}

/** Attribute value labels for the server-rendered report and summaries. */
export function financesAttributeOptions(
  tr: Translator,
): Pick<FinancesClassificationLabels, "natureOption" | "recurringOption" | "costTypeOption" | "beneficiaryOption" | "reimbursableOption"> {
  const labels = financesClassificationLabels(tr);
  return {
    natureOption: labels.natureOption,
    recurringOption: labels.recurringOption,
    costTypeOption: labels.costTypeOption,
    beneficiaryOption: labels.beneficiaryOption,
    reimbursableOption: labels.reimbursableOption,
  };
}

