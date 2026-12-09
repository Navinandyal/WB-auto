import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/app_config.dart';
import '../providers/providers.dart';
import '../widgets/admin_ui.dart';
import '../widgets/common.dart';
import 'appearance_screen.dart';
import 'security_settings_screen.dart';

class AdminSettingsScreen extends ConsumerWidget {
  const AdminSettingsScreen({super.key,this.embedded=false});
  final bool embedded;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final accent=Theme.of(context).colorScheme.primary;
    final items=<Widget>[
        if(!embedded) const AdminHeader(
          'Preferences',
          'Choose how GreetSync looks and protect your account.',
          icon: Icons.settings_outlined,
        ),
        AdminPanel(
          title: 'Account preferences',
          children: [
            _tile(
              Icons.fingerprint,
              'Security & biometric login',
              'Protect your admin account',
              () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => const SecuritySettingsScreen(),
                ),
              ),
            ),
            const Divider(),
            _tile(
              Icons.palette_outlined,
              'Appearance',
              'Choose theme and accent colors',
              () => Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const AppearanceScreen()),
              ),
            ),
          ],
        ),
        AdminPanel(
          title: 'Policies on our website',
          children: [
            _tile(
              Icons.privacy_tip_outlined,
              'Privacy policy',
              'Open the current privacy policy',
              () => _policy(context, AppConfig.privacyPolicyUrl),
            ),
            const Divider(),
            _tile(
              Icons.description_outlined,
              'Terms & conditions',
              'Open the current terms of use',
              () => _policy(context, AppConfig.termsConditionsUrl),
            ),
          ],
        ),
        OutlinedButton.icon(
          style:OutlinedButton.styleFrom(foregroundColor:accent,side:BorderSide(color:accent)),
          onPressed: () async {
            if(await adminConfirm(context,'Log out?','End this administrator session?') && context.mounted){
              await ref.read(authProvider.notifier).signOut();
            }
          },
          icon: const Icon(Icons.logout),
          label: const Text('Log out'),
        ),
      ];
    return embedded?Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:items):ListView(padding:const EdgeInsets.all(20),children:items);
  }

  Widget _tile(
    IconData icon,
    String title,
    String subtitle,
    VoidCallback onTap,
  ) => ListTile(
    contentPadding: EdgeInsets.zero,
    leading: Builder(builder:(context)=>Container(padding:const EdgeInsets.all(10),
      decoration:BoxDecoration(color:Theme.of(context).colorScheme.primary.withOpacity(.10),borderRadius:BorderRadius.circular(12)),
      child:Icon(icon,color:Theme.of(context).colorScheme.primary))),
    title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
    subtitle: Text(subtitle),
    trailing: const Icon(Icons.chevron_right),
    onTap: onTap,
  );
  Future<void> _policy(BuildContext context, String url) async {
    try {
      final uri = Uri.parse(url);
      if (uri.scheme != 'https' ||
          uri.host.isEmpty ||
          uri.userInfo.isNotEmpty) {
        throw const FormatException('A public HTTPS policy URL is required.');
      }
      final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!ok && context.mounted)
        showAppMessage(context, 'Could not open the website.', error: true);
    } catch (e) {
      if (context.mounted)
        showAppMessage(context, 'Could not open the website: $e', error: true);
    }
  }
}
