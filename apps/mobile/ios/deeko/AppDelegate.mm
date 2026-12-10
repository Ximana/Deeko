#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <React/RCTLinkingManager.h>
#import <Firebase.h>
#if __has_include(<GoogleSignIn/GoogleSignIn.h>)
#import <GoogleSignIn/GoogleSignIn.h>
#endif

// Splash nativo (react-native-bootsplash). Com frameworks estáticos o cabeçalho vem do framework.
#if __has_include(<RNBootSplash/RNBootSplash.h>)
#import <RNBootSplash/RNBootSplash.h>
#else
#import "RNBootSplash.h"
#endif

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  // Firebase: tem de ser a primeira coisa a arrancar (lê o GoogleService-Info.plist do ambiente).
  [FIRApp configure];

  self.moduleName = @"deeko";
  // You can add your custom initial props in the dictionary below.
  // They will be passed down to the ViewController used by React Native.
  self.initialProps = @{};

  return [super application:application didFinishLaunchingWithOptions:launchOptions];
}

// Mostra o splash nativo (BootSplash.storyboard) por cima da app até o JavaScript o esconder
// (BootSplash.hide() em src/components/EcraAbertura.js).
- (void)customizeRootView:(RCTRootView *)rootView
{
  [super customizeRootView:rootView];
  [RNBootSplash initWithStoryboard:@"BootSplash" rootView:rootView];
}

// Fase 14 - deep links: o esquema próprio (deeko://) e os Universal Links chegam ao `Linking` do React Native.
- (BOOL)application:(UIApplication *)application openURL:(NSURL *)url options:(NSDictionary<UIApplicationOpenURLOptionsKey, id> *)options
{
#if __has_include(<GoogleSignIn/GoogleSignIn.h>)
  // Regresso do Google Sign-In (esquema REVERSED_CLIENT_ID); os restantes links seguem para o Linking do RN.
  if ([GIDSignIn.sharedInstance handleURL:url]) {
    return YES;
  }
#endif
  return [RCTLinkingManager application:application openURL:url options:options];
}

- (BOOL)application:(UIApplication *)application continueUserActivity:(NSUserActivity *)userActivity restorationHandler:(void (^)(NSArray<id<UIUserActivityRestoring>> *_Nullable))restorationHandler
{
  return [RCTLinkingManager application:application continueUserActivity:userActivity restorationHandler:restorationHandler];
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end
