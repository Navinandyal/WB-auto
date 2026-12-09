import '../widgets/message_center_widgets.dart';
import 'automation_batches_panel.dart';
import '../core/delivery_error.dart';
import 'dart:async';
import '../widgets/whatsapp_message_preview.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../models/models.dart';
import '../providers/providers.dart';
import '../theme/business_theme.dart';
import '../widgets/common.dart';
import 'create_automation_screen.dart';
import 'whatsapp_connection_screen.dart';

class AutomationsScreen extends ConsumerStatefulWidget {
  const AutomationsScreen({super.key});

  @override
  ConsumerState<AutomationsScreen> createState() => _AutomationsScreenState();
}

class _AutomationsScreenState extends ConsumerState<AutomationsScreen>
    with WidgetsBindingObserver {
  String get filter => ref.read(automationFilterProvider);
  set filter(String value) => ref.read(automationFilterProvider.notifier).state = value;
  Timer? _statusTimer;
  bool _refreshing = false;
  bool _showBatches = false;
  bool _loadingMore = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _statusTimer = Timer.periodic(
      const Duration(seconds: 30),
      (_) => _refreshPending(),
    );
  }

  Future<void> _refreshPending() async {
    if (!mounted ||
        !ref.read(scheduledPageVisibleProvider) ||
        _refreshing || _showBatches ||
        WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed ||
        ModalRoute.of(context)?.isCurrent != true)
      return;
    final feed = ref.read(automationsProvider);
    if (feed.hasError) {
      _refreshing = true;
      try {
        await ref.refresh(automationsProvider.future);
      } catch (_) {
        // Remain retryable on the next visible-screen tick.
      } finally {
        _refreshing = false;
      }
      return;
    }
    final list = feed.valueOrNull;
    final totals = ref.read(automationSummaryProvider).valueOrNull;
    final outstanding = ((totals?['queued'] as num?) ?? 0) + ((totals?['pending'] as num?) ?? 0);
    if (list == null ||
        (outstanding == 0 && !list.any(
          (item) => [
            'SCHEDULED',
            'ACCEPTED',
            'PROCESSING',
            'SENT',
            'DELIVERED',
          ].contains(item.status),
        )))
      return;
    _refreshing = true;
    try {
      ref.invalidate(automationSummaryProvider);
      await ref.read(automationsProvider.notifier).refreshStatuses();
      final refreshed = ref.read(automationsProvider).valueOrNull ?? list;
      if (mounted &&
          refreshed.any(
            (item) => list.any(
              (old) => old.id == item.id && old.status != item.status,
            ),
          ))
        ref.invalidate(dashboardProvider);
    } catch (_) {
      /* Keep the last known status until the next refresh. */
    } finally {
      _refreshing = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refreshPending();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _statusTimer?.cancel();
    super.dispose();
  }

  static String displayStatus(String status) {
    if (status == 'ACCEPTED') return 'AWAITING DELIVERY';
    if (status == 'SCHEDULED' || status == 'PROCESSING') return 'QUEUE';
    if (status == 'SENT') return 'SENT';
    if (status == 'DELIVERED') return 'DELIVERED';
    if (status == 'READ') return 'READ';
    if (status == 'FAILED') return 'FAILED';
    if (status == 'SIMULATED') return 'SIMULATED';
    if (status == 'PAUSED') return 'PAUSED';
    if (status == 'CANCELLED') return 'CANCELLED';
    return status;
  }

  static bool matchesFilter(Automation item, String filter) =>
      filter == 'ALL' ||
      (filter == 'OTHER' && !['SENT','DELIVERED','READ','FAILED','SCHEDULED','PROCESSING','ACCEPTED'].contains(item.status)) ||
      (filter == 'MESSAGE SENT' &&
          ['SENT', 'DELIVERED', 'READ'].contains(item.status)) ||
      displayStatus(item.status) == filter;

  Future<void> _loadMore() async {
    if (_loadingMore) return;
    setState(() => _loadingMore = true);
    try { await ref.read(automationsProvider.notifier).loadMore(); }
    catch (error) { if (mounted) showAppMessage(context, '$error', error: true); }
    finally { if (mounted) setState(() => _loadingMore = false); }
  }

  Future<void> _refreshHistory() async {
    ref.invalidate(automationSummaryProvider);
    await ref.refresh(automationsProvider.future);
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(automationFilterProvider);
    if (_showBatches) return AutomationBatchesPanel(
      key: ValueKey(ref.watch(authProvider).user?.id),
      onMessages: () => setState(() => _showBatches = false),
    );
    final history = ref.watch(automationsProvider);
    final summary = ref.watch(automationSummaryProvider);
    final totals = summary.valueOrNull;
    String count(String key) => totals == null ? '—' : '${totals[key] ?? 0}';
    return RefreshIndicator(
      onRefresh: _refreshHistory,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(18, 12, 18, 30),
        children: [
          Row(children: [
            const Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Scheduled Messages', style: TextStyle(fontSize: 25, fontWeight: FontWeight.w900, color: BusinessColors.ink)),
              SizedBox(height: 4), Text('Every audience. Every message.', style: TextStyle(color: BusinessColors.muted)),
            ])),
            IconButton.filled(onPressed: () async {
              await Navigator.push(context, MaterialPageRoute(settings: const RouteSettings(name: '/send-message'), builder: (_) => const CreateAutomationScreen(initialMode: 1)));
              if (!mounted) return;
              ref.invalidate(dashboardProvider); ref.invalidate(automationSummaryProvider);
            }, icon: const Icon(Icons.add_rounded), tooltip: 'Schedule a message'),
          ]),
          const SizedBox(height: 18),
          MessageViewTabs(batches: false, onChanged: (value) => setState(() => _showBatches = value)),
          const SizedBox(height: 18),
          MessageCenterTotals(totals: totals),
          if (summary.hasError) Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [
            const Expanded(child: Text('Totals could not be refreshed.', style: TextStyle(color: BusinessColors.muted))),
            TextButton(onPressed: () => ref.invalidate(automationSummaryProvider), child: const Text('Retry')),
          ])),
          const SizedBox(height: 18),
          SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
            _chip('ALL', 'All ${count('total')}'), _chip('QUEUE', 'Queued ${count('queued')}'),
            _chip('MESSAGE SENT', 'Sent ${count('sent')}'), _chip('FAILED', 'Failed ${count('failed')}'),
            _chip('AWAITING DELIVERY', 'Pending ${count('pending')}'),
            _chip('OTHER', 'Other ${count('other')}'),
          ])),
          const SizedBox(height: 12),
          history.when(skipError: true,
            loading: () => const Padding(padding: EdgeInsets.all(50), child: Center(child: CircularProgressIndicator())),
            error: (error, _) => ErrorState(error, onRetry: () => ref.invalidate(automationsProvider)),
            data: (list) {
              final items = list.where((item) => matchesFilter(item, filter)).toList();
              final hasMore = ref.read(automationsProvider.notifier).hasMore;
              return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(
                  '${items.length} messages shown · newest first', style: const TextStyle(fontSize: 12, color: BusinessColors.muted))),
                if (items.isEmpty) const Card(child: Padding(padding: EdgeInsets.all(30), child: Center(child: Text('No messages in this category.')))),
                ...items.map((item) => Padding(padding: const EdgeInsets.only(bottom: 12), child: _automationCard(item))),
                if (hasMore) HistoryMoreButton(loading: _loadingMore, onPressed: _loadMore),
                if (!hasMore && items.isNotEmpty) const Padding(padding: EdgeInsets.all(18), child: Center(child: Text('You’re all caught up', style: TextStyle(color: BusinessColors.muted)))),
              ]);
            },
          ),
        ],
      ),
    );
  }

  Widget _automationCard(Automation item) {
    final preview = item.messagePreview.trim();
    final executed = item.executedAt;

    return InkWell(
      onTap: () async {
        await Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => AutomationDetailsScreen(item: item),
          ),
        );
        ref.invalidate(automationsProvider);
        ref.invalidate(automationSummaryProvider);
        ref.invalidate(dashboardProvider);
      },
      borderRadius: BorderRadius.circular(20),
      child: Ink(
        padding: const EdgeInsets.all(15),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: BusinessColors.line),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SoftIcon(
                  _statusIcon(item.status),
                  color: _statusColor(item.status),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              item.contactName.isEmpty
                                  ? 'Unnamed contact'
                                  : item.contactName,
                              style: const TextStyle(
                                fontWeight: FontWeight.w900,
                                fontSize: 16,
                              ),
                            ),
                          ),
                          _status(item.status),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Text(
                        item.contactPhone,
                        style: const TextStyle(
                          fontSize: 12,
                          color: BusinessColors.muted,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFFF7F9FC),
                borderRadius: BorderRadius.circular(13),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.chat_bubble_outline_rounded,
                        size: 15,
                        color: BusinessColors.muted,
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          item.templateName,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 12,
                          ),
                        ),
                      ),
                      Text(
                        item.templateLanguage,
                        style: const TextStyle(
                          fontSize: 10,
                          color: BusinessColors.muted,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 7),
                  Text(
                    preview.isEmpty ? 'Template message' : preview,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      height: 1.35,
                      color: BusinessColors.ink,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 11),
            Row(
              children: [
                const Icon(
                  Icons.schedule_rounded,
                  size: 16,
                  color: BusinessColors.muted,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    '${item.sentNow ? 'Send Now' : 'Scheduled'}: ${DateFormat('dd MMM yyyy • hh:mm a').format(item.scheduledAt.toLocal())}',
                    style: const TextStyle(
                      fontSize: 11,
                      color: BusinessColors.muted,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            if (executed != null) ...[
              const SizedBox(height: 5),
              Row(
                children: [
                  const Icon(
                    Icons.send_rounded,
                    size: 15,
                    color: BusinessColors.muted,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Executed: ${DateFormat('dd MMM yyyy • hh:mm a').format(executed.toLocal())}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: BusinessColors.muted,
                      ),
                    ),
                  ),
                ],
              ),
            ],
            if (item.errorMessage != null &&
                item.errorMessage!.trim().isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                item.errorMessage!,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11,
                  color: _statusColor(item.status),
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _chip(String value, String label) => Padding(
    padding: const EdgeInsets.only(right: 8),
    child: ChoiceChip(
      selected: filter == value,
      label: Text(label),
      onSelected: (_) => setState(() => filter = value),
    ),
  );

  static Color _statusColor(String status) {
    final display = displayStatus(status);
    if (display == 'READ') return const Color(0xFF2F80ED);
    if (display == 'SENT' || display == 'DELIVERED')
      return BusinessColors.green;
    if (display == 'AWAITING DELIVERY') return const Color(0xFF2F80ED);
    if (display == 'FAILED') return Colors.redAccent;
    if (display == 'QUEUE') return const Color(0xFF2F80ED);
    if (display == 'SIMULATED') return Colors.deepPurple;
    if (display == 'PAUSED') return Colors.orange;
    if (display == 'CANCELLED') return Colors.grey;
    return Colors.grey;
  }

  static IconData _statusIcon(String status) {
    final display = displayStatus(status);
    if (display == 'DELIVERED' || display == 'READ')
      return Icons.done_all_rounded;
    if (display == 'SENT') return Icons.check_rounded;
    if (display == 'AWAITING DELIVERY') return Icons.hourglass_top_rounded;
    if (display == 'FAILED') return Icons.error_outline_rounded;
    if (display == 'QUEUE') return Icons.schedule_send_rounded;
    if (display == 'SIMULATED') return Icons.science_outlined;
    if (display == 'PAUSED') return Icons.pause_circle_outline_rounded;
    return Icons.block_outlined;
  }

  static Widget _status(String status) {
    final display = displayStatus(status);
    final color = _statusColor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
      decoration: BoxDecoration(
        color: color.withOpacity(.10),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        display,
        style: TextStyle(
          color: color,
          fontSize: 9,
          fontWeight: FontWeight.w900,
        ),
      ),
    );
  }
}

class AutomationDetailsScreen extends ConsumerStatefulWidget {
  const AutomationDetailsScreen({super.key, required this.item});

  final Automation item;

  @override
  ConsumerState<AutomationDetailsScreen> createState() =>
      _AutomationDetailsScreenState();
}

class _AutomationDetailsScreenState
    extends ConsumerState<AutomationDetailsScreen>
    with WidgetsBindingObserver {
  late Future<Map<String, dynamic>> _detailFuture;
  Timer? _deliveryTimer;
  bool _loadingDelivery = false;
  Map<String, dynamic>? _lastDetails;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _detailFuture = _loadDetails();
    _deliveryTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted &&
          !_loadingDelivery &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed &&
          ModalRoute.of(context)?.isCurrent == true)
        _pollDelivery();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _deliveryTimer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted && !_loadingDelivery)
      _reloadDetails();
  }

  Future<Map<String, dynamic>> _loadDetails() async {
    _loadingDelivery = true;
    try {
      final result = await ref
          .read(apiClientProvider)
          .get('/api/automations/${widget.item.id}');
      if (result is Map) {
        final status = '${result['automation']?['status'] ?? ''}';
        if (['READ', 'FAILED', 'CANCELLED', 'PAUSED'].contains(status))
          _deliveryTimer?.cancel();
        _lastDetails = result.cast<String, dynamic>();
        return _lastDetails!;
      }
      return <String, dynamic>{};
    } finally {
      _loadingDelivery = false;
    }
  }

  Future<void> _pollDelivery() async {
    if (_loadingDelivery || _lastDetails == null) {
      if (!_loadingDelivery && mounted) _reloadDetails();
      return;
    }
    _loadingDelivery = true;
    var changed = false;
    try {
      final rows = await ref.read(apiClientProvider).get('/api/automation-statuses', query: {'ids': '${widget.item.id}'});
      if (rows is List && rows.isNotEmpty && rows.first is Map) {
        final current = _lastDetails!['automation'];
        final next = rows.first as Map;
        if (current is Map) changed = next['status'] != current['status'] || next['errorMessage'] != current['errorMessage'] || next['executedAt'] != current['executedAt'];
      }
    } catch (_) {
      // Keep the last confirmed preview on a transient outage.
    } finally {
      _loadingDelivery = false;
    }
    if (mounted && changed) _reloadDetails();
  }

  void _reloadDetails() {
    if (_loadingDelivery) return;
    setState(() => _detailFuture = _loadDetails());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Automation Details'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: _reloadDetails,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: FutureBuilder<Map<String, dynamic>>(
        future: _detailFuture,
        builder: (context, snapshot) {
          Automation item = widget.item;
          List<Map<String, dynamic>> messageRecords = const [];

          final details = snapshot.data ?? _lastDetails;
          if (details != null) {
            final automationJson = details['automation'];
            if (automationJson is Map) {
              item = Automation.fromJson(
                automationJson.cast<String, dynamic>(),
              );
            }
            messageRecords = ((details['messages'] as List?) ?? const [])
                .whereType<Map>()
                .map((e) => e.cast<String, dynamic>())
                .toList();
          }

          final diagnosis = details?['deliveryDiagnosis'];
          final queued = item.status == 'SCHEDULED';

          return RefreshIndicator(
            onRefresh: () async {
              _reloadDetails();
              await _detailFuture;
            },
            child: ListView(
              padding: const EdgeInsets.fromLTRB(18, 10, 18, 24),
              children: [
                if (snapshot.connectionState == ConnectionState.waiting)
                  const LinearProgressIndicator(minHeight: 2),
                if (snapshot.hasError)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(
                      'Could not refresh message history. Showing saved automation information.',
                      style: TextStyle(
                        color: Colors.red.shade700,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Row(
                      children: [
                        SoftIcon(
                          _AutomationsScreenState._statusIcon(item.status),
                          color: _AutomationsScreenState._statusColor(
                            item.status,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                item.contactName.isEmpty
                                    ? 'Unnamed contact'
                                    : item.contactName,
                                style: const TextStyle(
                                  fontSize: 19,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                item.contactPhone,
                                style: const TextStyle(
                                  color: BusinessColors.muted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        _AutomationsScreenState._status(item.status),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Row(
                          children: [
                            Icon(Icons.message_outlined, size: 20),
                            SizedBox(width: 8),
                            Text(
                              'Message',
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(
                          item.templateName,
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 8),
                        if (item.variables['__legacy_preview'] == 'true')
                          const Text(
                            'Older send: original template version was not saved. This preview uses the available template content.',
                            style: TextStyle(
                              fontSize: 11,
                              color: BusinessColors.muted,
                            ),
                          ),
                        WhatsAppMessagePreview(
                          components: item.templateComponents,
                          variables: item.variables,
                        ),
                        if (item.variables.entries
                            .where((e) => !e.key.startsWith('_'))
                            .isNotEmpty) ...[
                          const SizedBox(height: 12),
                          const Text(
                            'Template values',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 6),
                          ...item.variables.entries
                              .where((e) => !e.key.startsWith('_'))
                              .map(
                                (e) => Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 2,
                                  ),
                                  child: Text(
                                    '{{${e.key}}}: ${e.value}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: BusinessColors.muted,
                                    ),
                                  ),
                                ),
                              ),
                        ],
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Automation Information',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        const SizedBox(height: 12),
                        _info(
                          item.sentNow ? 'Send Now' : 'Scheduled',
                          DateFormat(
                            'dd MMM yyyy, hh:mm a',
                          ).format(item.scheduledAt.toLocal()),
                        ),
                        _info('Time Zone', item.timezone),
                        _info(
                          'Template',
                          '${item.templateName} • ${item.templateLanguage}',
                        ),
                        _info('Recipient', item.contactPhone),
                        _info(
                          'Status',
                          _AutomationsScreenState.displayStatus(item.status),
                        ),
                        if (item.executedAt != null)
                          _info(
                            'Executed',
                            DateFormat(
                              'dd MMM yyyy, hh:mm a',
                            ).format(item.executedAt!.toLocal()),
                          ),
                        if (item.errorMessage != null &&
                            item.errorMessage!.isNotEmpty &&
                            diagnosis is! Map)
                          _info('Error', item.errorMessage!),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                _messageHistoryCard(
                  item,
                  messageRecords,
                  snapshot.connectionState,
                ),
                const SizedBox(height: 18),
                if (diagnosis is Map &&
                    [
                      'ACCEPTED',
                      'SENT',
                      'FAILED',
                      'PROCESSING',
                    ].contains(item.status))
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${diagnosis['title'] ?? 'Delivery reason'}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 16,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            '${diagnosis['message'] ?? ''}',
                            style: const TextStyle(height: 1.4),
                          ),
                          if (diagnosis['metaErrorCode'] != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: SelectableText(
                                'Meta / send error: ${diagnosis['metaErrorCode']}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                          if (diagnosis['retryAfter'] != null)
                            Text(
                              'Try after: ${DateFormat('dd MMM yyyy, hh:mm a').format(DateTime.parse('${diagnosis['retryAfter']}').toLocal())}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          if (diagnosis['messageId'] != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: SelectableText(
                                'WhatsApp message ID: ${diagnosis['messageId']}',
                                style: const TextStyle(fontSize: 11),
                              ),
                            ),
                          if (diagnosis['receiptReference'] != null)
                            Text(
                              'Callback reference: ${diagnosis['receiptReference']}',
                              style: const TextStyle(fontSize: 11),
                            ),
                          const SizedBox(height: 8),
                          Text(
                            '${diagnosis['action'] ?? ''}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: BusinessColors.muted,
                              height: 1.4,
                            ),
                          ),
                          if (diagnosis['diagnosticsWarning'] != null)
                            Text(
                              '${diagnosis['diagnosticsWarning']}',
                              style: const TextStyle(fontSize: 12),
                            ),
                        ],
                      ),
                    ),
                  ),
                if (item.status == 'ACCEPTED' &&
                    item.variables['__delivery_note'] != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(
                      item.variables['__delivery_note']!,
                      style: TextStyle(
                        color: Colors.orange.shade800,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                if (item.status == 'ACCEPTED' &&
                    item.variables['__delivery_tracking_warning'] != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(
                      'Delivery tracking needs attention: ${item.variables['__delivery_tracking_warning']}',
                      style: TextStyle(color: Colors.orange.shade800),
                    ),
                  ),
                if (item.status == 'ACCEPTED') ...[
                  const Text(
                    'Awaiting a status update from Meta. If the message has arrived but this status stays pending, check the WhatsApp delivery connection. Refreshing checks GreetSync’s recorded updates.',
                    style: TextStyle(color: BusinessColors.muted, height: 1.4),
                  ),
                  OutlinedButton.icon(
                    onPressed: () async {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => const WhatsAppConnectionScreen(),
                        ),
                      );
                      if (mounted) _reloadDetails();
                    },
                    icon: const Icon(Icons.settings_ethernet_rounded),
                    label: const Text('Check delivery connection'),
                  ),
                  const SizedBox(height: 12),
                ],
                if (queued) ...[
                  FilledButton.icon(
                    onPressed: () => _run(context, item),
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: const Text('Run Automation'),
                  ),
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: () => _cancel(context, item),
                    icon: const Icon(Icons.cancel_outlined),
                    label: const Text('Cancel Queue'),
                  ),
                ] else if (item.status != 'ACCEPTED' || diagnosis is! Map)
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: _AutomationsScreenState._statusColor(
                        item.status,
                      ).withOpacity(.08),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          _AutomationsScreenState._statusIcon(item.status),
                          color: _AutomationsScreenState._statusColor(
                            item.status,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            item.status == 'ACCEPTED' &&
                                    item.variables['__meta_message_status'] ==
                                        'unknown'
                                ? 'The send result is unknown. Waiting for a WhatsApp update.'
                                : _stateMessage(item.status),
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ),
                      ],
                    ),
                  ),
                if ((item.status == 'FAILED' ||
                        ['ACCEPTED', 'SENT'].contains(item.status)) &&
                    !(diagnosis is Map && diagnosis['canRetry'] == false)) ...[
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () => _sendAgain(item),
                    icon: const Icon(Icons.send_outlined),
                    label: const Text('Review & send again'),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _messageHistoryCard(
    Automation item,
    List<Map<String, dynamic>> records,
    ConnectionState state,
  ) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'WhatsApp Message Activity',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                  ),
                ),
                if (state == ConnectionState.waiting)
                  const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            if (records.isEmpty)
              Text(
                item.status == 'SCHEDULED'
                    ? 'This message is waiting in the queue. A delivery record will appear here after execution.'
                    : 'No outbound WhatsApp message record is available yet.',
                style: const TextStyle(
                  color: BusinessColors.muted,
                  height: 1.4,
                ),
              )
            else
              ...records.map(_messageRecord),
          ],
        ),
      ),
    );
  }

  Widget _messageRecord(Map<String, dynamic> record) {
    final status = (record['status'] ?? '').toString();
    final content = (record['content'] ?? '').toString().trim();
    final error = deliveryError(record['errorMessage'], record['errorCode']);
    final wamid = (record['whatsappMessageId'] ?? '').toString().trim();
    final variables = record['variables'];

    String fallbackContent = '';
    if (content.isEmpty &&
        variables is Map &&
        variables['_customMessage'] != null) {
      fallbackContent = variables['_customMessage'].toString();
    }

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(13),
      decoration: BoxDecoration(
        color: const Color(0xFFF7F9FC),
        borderRadius: BorderRadius.circular(13),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  (record['templateName'] ?? 'Template').toString(),
                  style: const TextStyle(fontWeight: FontWeight.w800),
                ),
              ),
              _AutomationsScreenState._status(status),
            ],
          ),
          if (content.isNotEmpty || fallbackContent.isNotEmpty) ...[
            const SizedBox(height: 7),
            Text(
              content.isNotEmpty ? content : fallbackContent,
              style: const TextStyle(height: 1.4),
            ),
          ],
          const SizedBox(height: 8),
          if (_formatApiTime(record['sentAt']) != null)
            _activityLine(
              Icons.send_rounded,
              'Sent',
              _formatApiTime(record['sentAt'])!,
            ),
          if (_formatApiTime(record['deliveredAt']) != null)
            _activityLine(
              Icons.done_all_rounded,
              'Delivered',
              _formatApiTime(record['deliveredAt'])!,
            ),
          if (_formatApiTime(record['readAt']) != null)
            _activityLine(
              Icons.mark_chat_read_outlined,
              'Read',
              _formatApiTime(record['readAt'])!,
            ),
          if (_formatApiTime(record['failedAt']) != null)
            _activityLine(
              Icons.error_outline_rounded,
              'Failed',
              _formatApiTime(record['failedAt'])!,
            ),
          if (wamid.isNotEmpty) ...[
            const SizedBox(height: 5),
            Text(
              'Message ID: $wamid',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, color: BusinessColors.muted),
            ),
          ],
          if (error.isNotEmpty) ...[
            const SizedBox(height: 5),
            Text(
              '${record['errorCode'] != null ? 'Meta error ${record['errorCode']}: ' : ''}$error',
              style: TextStyle(
                fontSize: 11,
                color: Colors.red.shade700,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ],
      ),
    );
  }

  static Widget _activityLine(IconData icon, String label, String time) =>
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            Icon(icon, size: 14, color: BusinessColors.muted),
            const SizedBox(width: 6),
            Text(
              '$label: $time',
              style: const TextStyle(fontSize: 11, color: BusinessColors.muted),
            ),
          ],
        ),
      );

  static String? _formatApiTime(dynamic raw) {
    if (raw == null) return null;
    final parsed = DateTime.tryParse(raw.toString());
    if (parsed == null) return null;
    return DateFormat('dd MMM yyyy • hh:mm a').format(parsed.toLocal());
  }

  static String _stateMessage(String status) {
    if (status == 'ACCEPTED')
      return 'Request accepted — waiting for WhatsApp’s delivery update. This is not a failure notification. See the reason above or check the delivery connection.';
    final display = _AutomationsScreenState.displayStatus(status);
    if (display == 'SENT')
      return 'WhatsApp confirms this message was sent. Recipient delivery is still being tracked.';
    if (display == 'DELIVERED')
      return 'WhatsApp confirms this message was delivered to the recipient.';
    if (display == 'READ')
      return 'WhatsApp confirms the recipient read this message.';
    if (display == 'FAILED') {
      return 'This automation failed. Review the error and message activity above.';
    }
    if (display == 'SIMULATED') {
      return 'This automation ran in simulation mode and was not delivered to a real phone.';
    }
    if (display == 'PAUSED') return 'This automation is paused.';
    if (display == 'CANCELLED') return 'This automation was cancelled.';
    return 'This automation is no longer in the queue.';
  }

  static Widget _info(String a, String b) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Text(a, style: const TextStyle(color: BusinessColors.muted)),
        ),
        Expanded(
          child: Text(
            b,
            textAlign: TextAlign.right,
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
        ),
      ],
    ),
  );

  Future<void> _sendAgain(Automation item) async {
    try {
      final response = await ref
          .read(apiClientProvider)
          .get('/api/automations/${item.id}');
      if (!mounted || response is! Map || response['automation'] is! Map)
        return;
      final latest = Automation.fromJson(
        (response['automation'] as Map).cast<String, dynamic>(),
      );
      if (!['FAILED', 'ACCEPTED', 'SENT'].contains(latest.status)) {
        showAppMessage(
          context,
          'This message is now ${latest.status.toLowerCase()}. Refresh its delivery activity before sending again.',
          error: true,
        );
        _reloadDetails();
        return;
      }
      final pending = latest.status != 'FAILED';
      if (pending &&
          (latest.executedAt == null ||
              DateTime.now().difference(latest.executedAt!) <
                  const Duration(minutes: 5))) {
        showAppMessage(
          context,
          'Wait five minutes for Meta delivery updates before creating another attempt.',
          error: true,
        );
        return;
      }
      if (pending &&
          [
            'held_for_quality_assessment',
            'paused',
          ].contains(latest.variables['__meta_message_status'])) {
        showAppMessage(
          context,
          'Meta is holding or pausing this delivery. Check WhatsApp Manager before creating another attempt.',
          error: true,
        );
        return;
      }
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Review another send attempt?'),
          content: Text(
            pending
                ? 'The original message might already have arrived or may still arrive later. Check with ${latest.contactName} first. Continuing accepts the risk of a duplicate. You will review the template, values and media before sending.'
                : 'Fix the delivery error first. You will review this recipient, template, values and media, then create a separate send attempt. The original activity stays in history.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(
                pending ? 'I checked — review again' : 'Review message',
              ),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
      final values = Map<String, String>.from(latest.variables)
        ..removeWhere(
          (key, _) => [
            '__retry_of',
            '__marketing_retry_after',
            '__send_retry_count',
            '__send_retry_reason',
            '__meta_message_status',
            '__delivery_note',
            '__delivery_tracking_warning',
          ].contains(key),
        );
      await Navigator.push(
        context,
        MaterialPageRoute(settings: const RouteSettings(name: '/send-message'), builder: (_) => CreateAutomationScreen(
            initialMode: 1,
            preferredTemplateId: latest.templateId,
            preselectedContactIds: [latest.contactId],
            initialSendNow: true,
            initialVariables: values,
            reviewFailedMessage: true,
            retryOfAutomationId: latest.id,
            duplicateAcknowledged: pending,
          ),
        ),
      );
      ref.invalidate(automationsProvider);
      if (mounted) _reloadDetails();
    } catch (error) {
      if (mounted) showAppMessage(context, '$error', error: true);
    }
  }

  Future<void> _run(BuildContext context, Automation item) async {
    try {
      final result = await ref
          .read(apiClientProvider)
          .post('/api/automations/${item.id}/run', data: {});
      ref.invalidate(automationsProvider);
      ref.invalidate(dashboardProvider);
      if (mounted) {
        final message = result is Map && result['message'] != null
            ? result['message'].toString()
            : 'Automation processed.';
        showAppMessage(
          context,
          message,
          error: result is Map && (result['failureCount'] ?? 0) > 0,
        );
        _reloadDetails();
      }
    } catch (e) {
      if (mounted) showAppMessage(context, '$e', error: true);
    }
  }

  Future<void> _cancel(BuildContext context, Automation item) async {
    try {
      await ref
          .read(apiClientProvider)
          .post('/api/automations/${item.id}/cancel', data: {});
      ref.invalidate(automationsProvider);
      ref.invalidate(dashboardProvider);
      if (mounted) _reloadDetails();
    } catch (e) {
      if (mounted) showAppMessage(context, '$e', error: true);
    }
  }
}
