#import <Cocoa/Cocoa.h>
static NSWindow *win;
static NSControl *fields[64];
static NSMutableArray *ordinary, *certs;
static BOOL certificateControls;
static int action;
static int height;
@interface LVController : NSObject <NSWindowDelegate>
@end
@implementation LVController
-(void)pressed:(NSControl*)sender {action=(int)sender.tag;}
-(BOOL)windowShouldClose:(NSWindow*)sender {action=10;return NO;}
@end
static LVController *controller;
static NSString *str(const char *s){return [NSString stringWithUTF8String:s];}
static void app(void){
 [NSApplication sharedApplication];
 [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
}
void begin(int w,int h){
 @autoreleasepool{
 app();height=h;ordinary=[NSMutableArray new];certs=[NSMutableArray new];
 NSMenu *menu=[NSMenu new];
 NSMenuItem *top=[menu addItemWithTitle:@"" action:NULL keyEquivalent:@""];
 NSMenu *main=[NSMenu new];
 [main addItemWithTitle:@"退出连接助手" action:@selector(performClose:) keyEquivalent:@"q"];
 [top setSubmenu:main];
 NSMenu *edit=[NSMenu new];
 [edit addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
 [edit addItemWithTitle:@"复制" action:@selector(copy:) keyEquivalent:@"c"];
 [edit addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
 [edit addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
 [[menu addItemWithTitle:@"编辑" action:NULL keyEquivalent:@""] setSubmenu:edit];
 [NSApp setMainMenu:menu];
 win=[[NSWindow alloc]initWithContentRect:NSMakeRect(0,0,w,h) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable backing:NSBackingStoreBuffered defer:NO];
 controller=[LVController new];win.delegate=controller;win.title=@"连接助手 · Codex";[win center];
 }}
void make(int kind,int ident,int x,int y,int w,int h,const char*text){
 @autoreleasepool{
 NSControl *v;
 if(kind==7){v=[[[NSSecureTextField alloc] initWithFrame:NSZeroRect] autorelease];}else if(kind==6){v=[[[NSPopUpButton alloc]initWithFrame:NSZeroRect pullsDown:NO]autorelease];}else if(kind==3||kind==4){
 NSButton *b=[NSButton buttonWithTitle:str(text) target:controller action:@selector(pressed:)];
 if(kind==4){[b setButtonType:NSButtonTypeSwitch];[b setTarget:nil];[b setAction:NULL];}
 if(ident==2||ident==1||ident==15)b.bezelColor=NSColor.controlAccentColor;
 v=b;
 }else{
 NSTextField *f=(kind==2||kind==8)?[NSTextField textFieldWithString:str(text)]:[NSTextField wrappingLabelWithString:str(text)];
 if(kind==1){f.font=[NSFont systemFontOfSize:17 weight:NSFontWeightSemibold];}
 else if(kind==5){f.font=[NSFont systemFontOfSize:12];f.textColor=NSColor.secondaryLabelColor;}
 if(ident==21)f.textColor=NSColor.controlAccentColor;
 if(kind==2||kind==8)f.usesSingleLineMode=YES;
 if(kind==8){f.editable=NO;f.selectable=YES;}
 v=f;
 }
 v.tag=ident;v.frame=NSMakeRect(x,height-y-h,w,h);
 [win.contentView addSubview:v];
 if(certificateControls){[certs addObject:v];v.hidden=YES;}
 else if(y>=117&&y<625)[ordinary addObject:v];
 if(ident>0)fields[ident]=v;
 }}
void show(void){@autoreleasepool{[NSApp finishLaunching];[win makeKeyAndOrderFront:nil];[NSApp activateIgnoringOtherApps:YES];}}
int step(void){@autoreleasepool{
 NSEvent *e=[NSApp nextEventMatchingMask:NSEventMaskAny untilDate:[NSDate dateWithTimeIntervalSinceNow:0.14] inMode:NSDefaultRunLoopMode dequeue:YES];
 if(e)[NSApp sendEvent:e];[NSApp updateWindows];
 int a=action;action=0;return a;
}}
void title(int i,const char *s){@autoreleasepool{
 if([fields[i] isKindOfClass:[NSButton class]])[(NSButton*)fields[i] setTitle:str(s)];else fields[i].stringValue=str(s);
}}
void enableWidget(int i,int on){@autoreleasepool{
 if(i==2&&on&&!fields[i].enabled){[win deminiaturize:nil];[win makeKeyAndOrderFront:nil];[NSApp requestUserAttention:NSInformationalRequest];}
 fields[i].enabled=on;
}}
char *readValue(int i){@autoreleasepool{return strdup(fields[i].stringValue.UTF8String);}}
int checkedWidget(int i){return [(NSButton*)fields[i] state]==NSControlStateValueOn;}
void copyValue(const char *s){@autoreleasepool{NSPasteboard *b=NSPasteboard.generalPasteboard;[b clearContents];[b setString:str(s) forType:NSPasteboardTypeString];}}
int alert(const char*s,int confirm){@autoreleasepool{
 app();[NSApp activateIgnoringOtherApps:YES];NSAlert *a=[NSAlert new];a.messageText=@"连接助手";a.informativeText=str(s);
 [a addButtonWithTitle:confirm?@"取消":@"知道了"];if(confirm)[a addButtonWithTitle:@"继续"];return [a runModal]==NSAlertSecondButtonReturn;
}}

void clearChoicesNative(int i){@autoreleasepool{[(NSPopUpButton*)fields[i] removeAllItems];}}
void addChoiceNative(int i,const char*s){@autoreleasepool{[(NSPopUpButton*)fields[i] addItemWithTitle:str(s)];}}
void chooseNative(int i,int n){@autoreleasepool{[(NSPopUpButton*)fields[i] selectItemAtIndex:n];}}
int selectionNative(int i){return (int)[(NSPopUpButton*)fields[i] indexOfSelectedItem];}

void startCertificateControls(void){certificateControls=YES;}
void showCertificateControls(int on){@autoreleasepool{
 [win makeFirstResponder:nil];
 for(NSControl *v in ordinary)v.hidden=on;
 for(NSControl *v in certs)v.hidden=!on;
 if(on)[win makeFirstResponder:fields[35]];
}}
void setCheckedWidget(int i,int on){[(NSButton*)fields[i] setState:on?NSControlStateValueOn:NSControlStateValueOff];}
