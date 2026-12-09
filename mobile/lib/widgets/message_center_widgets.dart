import 'package:flutter/material.dart';
import '../theme/business_theme.dart';

class MessageViewTabs extends StatelessWidget {
  const MessageViewTabs({super.key, required this.batches, required this.onChanged});
  final bool batches;
  final ValueChanged<bool> onChanged;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(5),
    decoration: BoxDecoration(color: const Color(0xFFEDF2F5), borderRadius: BorderRadius.circular(18)),
    child: Row(children: [
      _tab(context, false, Icons.chat_bubble_outline_rounded, 'Messages'),
      _tab(context, true, Icons.groups_rounded, 'Groups / batches'),
    ]),
  );
  Widget _tab(BuildContext context, bool value, IconData icon, String label) {
    final selected = batches == value;
    final color = selected ? Theme.of(context).colorScheme.primary : BusinessColors.muted;
    return Expanded(child: Semantics(selected: selected, button: true, child: Material(
      color: selected ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(13),
      child: InkWell(onTap: () => onChanged(value), borderRadius: BorderRadius.circular(13),
        child: Padding(padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 6),
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            Icon(icon, color: color, size: 19), const SizedBox(width: 7),
            Flexible(child: Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w800))),
          ]),
        ),
      ),
    )));
  }
}

class MessageCenterTotals extends StatelessWidget {
  const MessageCenterTotals({super.key, required this.totals});
  final Map<String,dynamic>? totals;
  String _value(String key) => totals == null ? '—' : '${totals![key] ?? 0}';
  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).colorScheme.primary;
    return Container(
      padding: const EdgeInsets.symmetric(vertical:12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Row(children: [Icon(Icons.insights_rounded, color: BusinessColors.muted, size: 20), SizedBox(width: 8),
          Expanded(child: Text('Scheduled Message Center', style: TextStyle(color: BusinessColors.ink, fontWeight: FontWeight.w800)))]),
        const SizedBox(height: 12),
        Text(_value('total'), style: const TextStyle(color: BusinessColors.ink, fontSize: 25, fontWeight: FontWeight.w900)),
        const Text('All message records · complete history', style: TextStyle(color: BusinessColors.muted, fontSize: 12)),
        const SizedBox(height: 18),
        LayoutBuilder(builder: (context, constraints) => Wrap(spacing: 8, runSpacing: 8, children: [
          for (final item in const [('sent','Sent',Color(0xFF147D50)),('failed','Failed',Color(0xFFBA2633)),
            ('queued','Queued',Color(0xFF2264AB)),('pending','Pending',Color(0xFF8A5D00)),('other','Other',BusinessColors.muted)])
            SizedBox(width: (constraints.maxWidth - 16) / 3, child: Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: accent.withOpacity(.06), borderRadius: BorderRadius.circular(13)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(_value(item.$1), style: TextStyle(color: item.$3, fontWeight: FontWeight.w900, fontSize: 20)),
                Text(item.$2, style: const TextStyle(color: BusinessColors.muted, fontSize: 11)),
              ]),
            )),
        ])),
      ]),
    );
  }
}

class HistoryMoreButton extends StatelessWidget {
  const HistoryMoreButton({super.key, required this.loading, required this.onPressed, this.label = '50 more messages'});
  final bool loading;
  final VoidCallback onPressed;
  final String label;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 16),
    child: Center(child: OutlinedButton.icon(
      onPressed: loading ? null : onPressed,
      icon: loading ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.add_rounded),
      label: Text(loading ? 'Loading…' : label),
      style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 17)),
    )),
  );
}
