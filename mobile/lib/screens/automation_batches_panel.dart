import '../widgets/message_center_widgets.dart';
import '../theme/business_theme.dart';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../models/models.dart';
import '../providers/providers.dart';
import '../widgets/common.dart';
import '../widgets/whatsapp_message_preview.dart';

/// Database totals, never totals inferred from a truncated message-history page.
class AutomationBatchesPanel extends ConsumerStatefulWidget {
  const AutomationBatchesPanel({super.key, required this.onMessages});
  final VoidCallback onMessages;
  @override
  ConsumerState<AutomationBatchesPanel> createState() => _AutomationBatchesPanelState();
}

class _AutomationBatchesPanelState extends ConsumerState<AutomationBatchesPanel> {
  int? before;
  final previous = <int?>[];
  Timer? timer;
  String get query => before == null ? '' : '?before=$before';
  @override
  void initState() {
    super.initState();
    timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!mounted || !ref.read(scheduledPageVisibleProvider) ||
          WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed ||
          ModalRoute.of(context)?.isCurrent != true) return;
      final state = ref.read(automationBatchesProvider(query));
      if (state.isLoading) return;
      final data = state.valueOrNull;
      if (data != null && (data['items'] as List).any((r) =>
          (r['queued'] as num) + (r['pending'] as num) > 0)) {
        ref.invalidate(automationBatchesProvider(query));
      }
      final totals = ref.read(automationSummaryProvider);
      if (!totals.isLoading && totals.valueOrNull != null &&
          ((totals.valueOrNull!['queued'] as num) + (totals.valueOrNull!['pending'] as num) > 0)) {
        ref.invalidate(automationSummaryProvider);
      }
    });
  }
  @override
  void dispose() { timer?.cancel(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final data = ref.watch(automationBatchesProvider(query));
    final summary = ref.watch(automationSummaryProvider);
    return RefreshIndicator(
      onRefresh: () async { ref.invalidate(automationSummaryProvider); await ref.refresh(automationBatchesProvider(query).future); },
      child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(18, 12, 18, 30), children: [
        const Text('Scheduled Messages', style: TextStyle(fontSize: 25, fontWeight: FontWeight.w900, color: BusinessColors.ink)),
        const SizedBox(height: 4),
        const Text('Your campaigns at a glance.', style: TextStyle(color: BusinessColors.muted)),
        const SizedBox(height: 18),
        MessageViewTabs(batches: true, onChanged: (value) { if (!value) widget.onMessages(); }),
        const SizedBox(height: 18),
        MessageCenterTotals(totals: summary.valueOrNull),
        if (summary.hasError) TextButton(onPressed: () => ref.invalidate(automationSummaryProvider), child: const Text('Retry message totals')),
        const Padding(padding: EdgeInsets.symmetric(vertical: 18), child: Row(children: [
          Expanded(child: Text('Groups & batches', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900))),
          Text('Tap to view recipients', style: TextStyle(fontSize: 11, color: BusinessColors.muted)),
        ])),
        data.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ErrorState(e, onRetry: () => ref.invalidate(automationBatchesProvider(query))),
          data: (page) {
            final rows = (page['items'] as List).whereType<Map>().toList();
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (rows.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Text('No message batches yet.')),
              ...rows.map((row) => Card(margin: const EdgeInsets.only(bottom: 14), child: InkWell(
                borderRadius: BorderRadius.circular(18),
                onTap: () async {
                  await Navigator.push(context, MaterialPageRoute(builder: (_) => AutomationBatchDetail(
                    batchKey: '${row['batchKey']}', label: '${row['label']}',
                  )));
                  if (mounted) { ref.invalidate(automationBatchesProvider(query)); ref.invalidate(automationSummaryProvider); }
                },
                child: Padding(padding: const EdgeInsets.all(16), child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(
                        color: Theme.of(context).colorScheme.primary.withOpacity(.10), borderRadius: BorderRadius.circular(14)),
                        child: Icon(Icons.groups_rounded, color: Theme.of(context).colorScheme.primary)),
                      const SizedBox(width: 12),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${row['label']}', maxLines: 2, overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: BusinessColors.ink)),
                        const SizedBox(height: 4),
                        Text('${row['templateName'] ?? 'Message'} · ${row['total']} recipients', style: const TextStyle(fontSize: 12, color: BusinessColors.muted)),
                      ])),
                      const Icon(Icons.chevron_right_rounded, color: BusinessColors.muted),
                    ]),
                    const SizedBox(height: 14),
                    Row(children: [const Icon(Icons.schedule_rounded, size: 14, color: BusinessColors.muted), const SizedBox(width: 6),
                      Expanded(child: Text(DateFormat('dd MMM yyyy · hh:mm a').format(DateTime.parse('${row['scheduledAt']}').toLocal()),
                        style: const TextStyle(fontSize: 12, color: BusinessColors.muted)))]),
                    const SizedBox(height: 12),
                    ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(
                      minHeight: 6, value: (row['total'] as num) == 0 ? 0 : ((row['sent'] as num) / (row['total'] as num)).clamp(0.0,1.0).toDouble(),
                      backgroundColor: const Color(0xFFEDF2F5))),
                    const SizedBox(height: 10),
                    Wrap(spacing: 8, runSpacing: 6, children: [
                      _count('Sent', row['sent'], Colors.green), _count('Failed', row['failed'], Colors.red),
                      _count('Queued', row['queued'], Colors.blue), _count('Pending', row['pending'], Colors.orange),
                      if ((row['other'] as num) > 0) _count('Other', row['other'], Colors.grey),
                    ]),
                  ],
                )),
              ))),
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                TextButton(onPressed: previous.isEmpty ? null : () => setState(() => before = previous.removeLast()), child: const Text('Previous')),
                TextButton(onPressed: page['nextCursor'] == null ? null : () => setState(() {
                  previous.add(before); before = (page['nextCursor'] as num).toInt();
                }), child: const Text('Next batches')),
              ]),
            ]);
          },
        ),
      ]),
    );
  }
  Widget _count(String label, dynamic count, Color color) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
    decoration: BoxDecoration(color: color.withOpacity(.07), borderRadius: BorderRadius.circular(10)),
    child: Text('$count $label', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color.lerp(color, Colors.black, .25))),
  );
}

class AutomationBatchDetail extends ConsumerStatefulWidget {
  const AutomationBatchDetail({super.key, required this.batchKey, required this.label});
  final String batchKey, label;
  @override
  ConsumerState<AutomationBatchDetail> createState() => _AutomationBatchDetailState();
}
class _AutomationBatchDetailState extends ConsumerState<AutomationBatchDetail> {
  Timer? timer;
  bool polling = false;
  @override
  void initState() {
    super.initState();
    timer = Timer.periodic(const Duration(seconds: 30), (_) => _refreshStatuses());
  }
  @override
  void dispose() { timer?.cancel(); super.dispose(); }
  Future<void> _refreshStatuses() async {
    if (!mounted || polling || ModalRoute.of(context)?.isCurrent != true ||
        WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) return;
    final currentQuery = query;
    final state = ref.read(automationBatchMessagesProvider(currentQuery));
    if (state.isLoading) return;
    final rows = (state.valueOrNull?['items'] as List? ?? const []).whereType<Map>().toList();
    if (!rows.any((r) => ['SCHEDULED','PROCESSING','ACCEPTED','SENT','DELIVERED'].contains(r['status']))) return;
    final owner = ref.read(authProvider).user?.id;
    if (owner == null) return;
    polling = true;
    try {
      final statuses = await ref.read(apiClientProvider).get(
        '/api/automation-statuses?ids=${rows.map((r) => r['id']).join(',')}',
      );
      if (!mounted || owner != ref.read(authProvider).user?.id || query != currentQuery) return;
      if (statuses is List && statuses.whereType<Map>().any((updated) => rows.any(
          (old) => old['id'] == updated['id'] &&
            (old['status'] != updated['status'] || old['errorMessage'] != updated['errorMessage'])))) {
        ref.invalidate(automationBatchMessagesProvider(currentQuery));
      }
    } catch (_) {
      // Retain confirmed rows; pull-to-refresh remains available.
    } finally { polling = false; }
  }
  String _statusLabel(String value) => const {
    'SCHEDULED':'Queued', 'PROCESSING':'Sending', 'ACCEPTED':'Pending confirmation',
    'SENT':'Sent', 'DELIVERED':'Delivered', 'READ':'Read', 'FAILED':'Failed',
    'PAUSED':'Paused', 'CANCELLED':'Cancelled', 'SIMULATED':'Simulated',
  }[value] ?? value;
  String status = 'ALL';
  int? before;
  final previous = <int?>[];
  String get query => '?batch=${Uri.encodeQueryComponent(widget.batchKey)}&status=$status${before == null ? '' : '&before=$before'}';
  @override
  Widget build(BuildContext context) {
    final data = ref.watch(automationBatchMessagesProvider(query));
    return Scaffold(appBar: AppBar(title: const Text('Batch details')), body: RefreshIndicator(
      onRefresh: () async { await ref.refresh(automationBatchMessagesProvider(query).future); },
      child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(18), children: [
        Container(padding: const EdgeInsets.all(20), decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.primary.withOpacity(.08), borderRadius: BorderRadius.circular(22)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(Icons.groups_rounded, size: 30, color: Theme.of(context).colorScheme.primary), const SizedBox(height: 12),
            Text(widget.label, style: const TextStyle(fontSize: 23, fontWeight: FontWeight.w900, color: BusinessColors.ink)),
            const SizedBox(height: 6), const Text('Recipient delivery results', style: TextStyle(color: BusinessColors.muted)),
          ])),
        const SizedBox(height: 18),
        Wrap(spacing: 8, children: ['ALL','SENT','FAILED','QUEUED','PENDING','OTHER'].map((value) => ChoiceChip(
          label: Text(value == 'PENDING' ? 'Pending' : '${value[0]}${value.substring(1).toLowerCase()}'), selected: status == value,
          onSelected: (_) => setState(() { status = value; before = null; previous.clear(); }),
        )).toList()),
        const SizedBox(height: 12),
        data.when(loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ErrorState(e, onRetry: () => ref.invalidate(automationBatchMessagesProvider(query))),
          data: (page) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if ((page['items'] as List).isEmpty) const Padding(padding: EdgeInsets.all(24), child: Text('No messages in this category.')),
            ...(page['items'] as List).whereType<Map>().map((row) {
              final item = Automation.fromJson(row.cast<String, dynamic>());
              return Card(margin: const EdgeInsets.only(bottom: 12), child: ExpansionTile(
                tilePadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                collapsedShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                leading: CircleAvatar(backgroundColor: item.status == 'FAILED' ? const Color(0xFFFFECEC) : const Color(0xFFEAF6F0),
                  child: Icon(item.status == 'FAILED' ? Icons.error_outline_rounded : Icons.person_outline_rounded, color: item.status == 'FAILED' ? Colors.red : BusinessColors.greenDark)),
                title: Text(item.contactName, style: const TextStyle(fontWeight: FontWeight.w800)),
                subtitle: Text('${item.contactPhone} · ${_statusLabel(item.status)}', style: const TextStyle(fontSize: 12)),
                children: [Padding(padding: const EdgeInsets.all(12), child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    if ((item.errorMessage ?? '').isNotEmpty) Text(item.errorMessage!, style: const TextStyle(color: Colors.red)),
                    WhatsAppMessagePreview(components: item.templateComponents, variables: item.variables),
                  ],
                ))],
              ));
            }),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              TextButton(onPressed: previous.isEmpty ? null : () => setState(() => before = previous.removeLast()), child: const Text('Previous')),
              TextButton(onPressed: page['nextCursor'] == null ? null : () => setState(() {
                previous.add(before); before = (page['nextCursor'] as num).toInt();
              }), child: const Text('Next contacts')),
            ]),
          ]),
        ),
      ]),
    ));
  }
}
