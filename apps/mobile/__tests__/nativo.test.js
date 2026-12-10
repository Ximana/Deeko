/** @jest-environment node */
/**
 * Coerência da configuração NATIVA (android/ e ios/). Não compila nada - apanha os erros
 * de ligação que só rebentariam no primeiro build: ficheiros referenciados que não existem,
 * fontes por ligar, permissões em falta, flavors sem recursos.
 */
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const ler = rel => fs.readFileSync(path.join(raiz, rel), 'utf8');
const existe = rel => fs.existsSync(path.join(raiz, rel));

const manifest = ler('android/app/src/main/AndroidManifest.xml');
const pbxproj = ler('ios/deeko.xcodeproj/project.pbxproj');
const plist = ler('ios/deeko/Info.plist');
const gradleApp = ler('android/app/build.gradle');

describe('Android', () => {
  it('declara as permissões de que a app depende (localização, serviço em 1.º plano, notificações)', () => {
    [
      'INTERNET', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'FOREGROUND_SERVICE',
      // Sem esta, no Android 14 a app fecha ao iniciar uma actividade.
      'FOREGROUND_SERVICE_LOCATION', 'POST_NOTIFICATIONS',
    ].forEach(p => expect(manifest).toContain(`android.permission.${p}`));
  });

  it('o serviço do Notifee é do tipo "location" e substitui o da biblioteca', () => {
    expect(manifest).toMatch(/app\.notifee\.core\.ForegroundService[\s\S]*foregroundServiceType="location"[\s\S]*tools:replace/);
  });

  it('NÃO declara CAMERA (senão o image-picker passaria a exigir permissão em runtime)', () => {
    expect(manifest).not.toContain('android.permission.CAMERA');
  });

  it('o ícone da notificação referido no código existe', () => {
    expect(ler('src/services/notificacaoActividade.js')).toContain("smallIcon: 'ic_notification'");
    expect(existe('android/app/src/main/res/drawable/ic_notification.xml')).toBe(true);
  });

  it('cada flavor tem nome da app e modelo de google-services com o pacote certo', () => {
    const pacotes = { dev: 'com.deeko.dev', staging: 'com.deeko.staging', prod: 'com.deeko' };
    Object.entries(pacotes).forEach(([flavor, pacote]) => {
      expect(ler(`android/app/src/${flavor}/res/values/strings.xml`)).toContain('name="app_name"');
      expect(ler(`android/app/src/${flavor}/google-services.json.example`)).toContain(`com.deeko${pacote.slice('com.deeko'.length)}`);
      expect(gradleApp).toMatch(new RegExp(`${flavor} \\{`));
    });
    // O nome da app NÃO pode estar também em main (seria "Duplicate resources").
    expect(existe('android/app/src/main/res/values/strings.xml')).toBe(false);
  });

  it('flavorDimensions fica dentro de `android {}` e não dentro de defaultConfig', () => {
    const defaultConfig = gradleApp.match(/defaultConfig \{[\s\S]*?\n    \}/)[0];
    expect(defaultConfig).not.toContain('flavorDimensions');
    expect(gradleApp).toContain('flavorDimensions "ambiente"');
  });

  it('o build de release usa a chave de release quando existe e nunca a publica no git', () => {
    expect(gradleApp).toContain('keystore.properties');
    const gitignore = ler('.gitignore');
    expect(gitignore).toContain('android/keystore.properties');
  });

  it('o splash nativo está ligado: tema no manifest e init na MainActivity', () => {
    expect(manifest).toContain('@style/BootTheme');
    const activity = ler('android/app/src/main/java/com/deeko/MainActivity.kt');
    expect(activity).toContain('RNBootSplash.init(this, R.style.BootTheme)');
    expect(ler('android/app/src/main/res/values/styles.xml')).toContain('name="BootTheme"');
    ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].forEach(d =>
      expect(existe(`android/app/src/main/res/drawable-${d}/bootsplash_logo.png`)).toBe(true));
  });

  it('há ícones de lançamento em todas as densidades (não os do template)', () => {
    ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].forEach(d => {
      expect(existe(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`)).toBe(true);
      expect(existe(`android/app/src/main/res/mipmap-${d}/ic_launcher_round.png`)).toBe(true);
    });
  });
});

describe('fontes', () => {
  const familias = [...new Set([...ler('src/theme/tipografia.js').matchAll(/Manrope-[A-Za-z]+/g)].map(m => m[0]))];

  it('as famílias usadas no código existem como ficheiros', () => {
    expect(familias.length).toBeGreaterThan(0);
    familias.forEach(f => expect(existe(`src/assets/fonts/${f}.otf`)).toBe(true));
  });

  it('Android: o RN procura-as em assets/fonts - têm de lá estar', () => {
    familias.forEach(f => expect(existe(`android/app/src/main/assets/fonts/${f}.otf`)).toBe(true));
  });

  it('iOS: estão no Info.plist (UIAppFonts) e no bundle (Resources do alvo)', () => {
    familias.forEach(f => {
      expect(plist).toContain(`<string>${f}.otf</string>`);
      expect(pbxproj).toMatch(new RegExp(`${f}\\.otf in Resources`));
    });
  });
});

describe('iOS', () => {
  it('TODOS os ficheiros que o projecto Xcode referencia existem (um caminho errado só rebenta no build)', () => {
    // Só as referências relativas a um grupo (sourceTree = "<group>"). O grupo deeko não tem `path`,
    // por isso os caminhos são relativos a ios/; o grupo dos testes tem `path = deekoTests`.
    const referencias = [...pbxproj.matchAll(/PBXFileReference;[^\n]*?path = "?([^;"]+)"?;[^\n]*?sourceTree = "<group>"/g)].map(m => m[1]);
    expect(referencias.length).toBeGreaterThan(10);
    // Os .xcconfig de "Target Support Files" são gerados pelo `pod install`: ainda não existem num clone limpo.
    const emFalta = referencias
      .filter(p => !p.startsWith('Target Support Files/'))
      .filter(p => !['ios', 'ios/deekoTests'].some(base => existe(path.join(base, p))));
    expect(emFalta).toEqual([]);
  });

  it('entitlements: Debug e Release apontam para ficheiros existentes, com as capabilities certas', () => {
    // O ficheiro vem de DEEKO_ENTITLEMENTS (sobreponível na linha de comandos: build sem assinatura usa deekoSideload.entitlements).
    expect(pbxproj).toContain('DEEKO_ENTITLEMENTS = deeko/deeko.entitlements');
    expect(pbxproj).toContain('DEEKO_ENTITLEMENTS = deeko/deekoRelease.entitlements');
    expect(pbxproj).toContain('CODE_SIGN_ENTITLEMENTS = "$(DEEKO_ENTITLEMENTS)"');
    expect(existe('ios/deeko/deekoSideload.entitlements')).toBe(true);
    const debug = ler('ios/deeko/deeko.entitlements');
    const release = ler('ios/deeko/deekoRelease.entitlements');
    expect(debug).toMatch(/aps-environment<\/key>\s*<string>development/);
    expect(release).toMatch(/aps-environment<\/key>\s*<string>production/);
    expect(release).toMatch(/appattest-environment<\/key>\s*<string>production/);
  });

  it('Sign in with Apple: a capability está nos entitlements de Debug E de Release', () => {
    ['ios/deeko/deeko.entitlements', 'ios/deeko/deekoRelease.entitlements'].forEach(f => {
      expect(ler(f)).toMatch(/com\.apple\.developer\.applesignin<\/key>\s*<array>\s*<string>Default<\/string>/);
    });
  });

  it('Run Scripts: Firebase por ambiente e Crashlytics, e scripts sem sandbox', () => {
    expect(pbxproj).toContain('[Deeko] Configurar Firebase (ambiente)');
    expect(pbxproj).toContain('[Deeko] Crashlytics: enviar dSYMs');
    expect(pbxproj).toMatch(/ENABLE_USER_SCRIPT_SANDBOXING = NO/);
    expect(pbxproj).toMatch(/DEEKO_ENV = dev/);
    expect(existe('ios/scripts/configurar-firebase.sh')).toBe(true);
    expect(fs.statSync(path.join(raiz, 'ios/scripts/configurar-firebase.sh')).mode & 0o111).not.toBe(0); // executável
  });

  it('o ficheiro do pbxproj não tem atributos inválidos', () => {
    expect(pbxproj).not.toMatch(/= undefined/);
  });

  it('Info.plist: descrições de privacidade preenchidas e modos de fundo', () => {
    ['NSLocationWhenInUseUsageDescription', 'NSLocationAlwaysAndWhenInUseUsageDescription', 'NSPhotoLibraryUsageDescription',
      'NSPhotoLibraryAddUsageDescription', 'NSCameraUsageDescription', 'NSMicrophoneUsageDescription'].forEach(chave => {
      expect(plist).toMatch(new RegExp(`<key>${chave}</key>\\s*<string>[^<]{10,}</string>`));
    });
    expect(plist).toMatch(/UIBackgroundModes[\s\S]*<string>location<\/string>/);
    expect(plist).toMatch(/UILaunchStoryboardName<\/key>\s*<string>BootSplash/);
  });

  it('AppDelegate: configura o Firebase antes de tudo e liga o splash', () => {
    const delegate = ler('ios/deeko/AppDelegate.mm');
    expect(delegate.indexOf('[FIRApp configure]')).toBeGreaterThan(0);
    expect(delegate.indexOf('[FIRApp configure]')).toBeLessThan(delegate.indexOf('didFinishLaunchingWithOptions:launchOptions]'));
    expect(delegate).toContain('initWithStoryboard:@"BootSplash"');
  });

  it('Podfile: frameworks estáticos para o Firebase', () => {
    const podfile = ler('ios/Podfile');
    expect(podfile).toContain('$RNFirebaseAsStaticFramework = true');
    expect(podfile).toContain("ENV['USE_FRAMEWORKS'] || 'static'");
  });

  it('ícone da app: ficheiro único de 1024 declarado no catálogo', () => {
    const contents = JSON.parse(ler('ios/deeko/Images.xcassets/AppIcon.appiconset/Contents.json'));
    expect(contents.images[0]).toMatchObject({ filename: 'icon-1024.png', size: '1024x1024' });
    expect(existe('ios/deeko/Images.xcassets/AppIcon.appiconset/icon-1024.png')).toBe(true);
  });

  it('modelos do GoogleService-Info.plist existem para os 3 ambientes', () => {
    ['dev', 'staging', 'prod'].forEach(a => expect(existe(`ios/Firebase/${a}/GoogleService-Info.plist.example`)).toBe(true));
  });
});

describe('dependências', () => {
  const pkg = JSON.parse(ler('package.json')).dependencies;

  it('todos os pacotes @react-native-firebase têm exactamente a mesma versão', () => {
    const versoes = Object.entries(pkg).filter(([n]) => n.startsWith('@react-native-firebase/')).map(([, v]) => v);
    expect(versoes.length).toBeGreaterThanOrEqual(7);
    expect(new Set(versoes).size).toBe(1);
  });

  it('Sign in with Apple: biblioteca fixada (a oficial do Firebase/RNFB para RN)', () => {
    expect(pkg['@invertase/react-native-apple-authentication']).toBe('2.5.1');
  });

  it('o bootsplash está na versão da geração do RN 0.74 (a 7.x é para RN >= 0.80)', () => {
    expect(pkg['react-native-bootsplash']).toBe('6.3.12');
    expect(pkg['react-native']).toBe('0.74.5');
  });
});
