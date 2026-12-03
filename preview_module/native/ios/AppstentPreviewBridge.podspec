Pod::Spec.new do |spec|
  spec.name = 'AppstentPreviewBridge'
  spec.version = '0.0.1'
  spec.summary = 'Private native transport for Appstent Preview'
  spec.homepage = 'https://github.com/Appversation/appstent-rn'
  spec.license = { :type => 'MIT' }
  spec.author = 'Appversation'
  spec.source = { :git => 'https://github.com/Appversation/appstent-rn.git' }
  spec.platform = :ios, '15.1'
  spec.source_files = '*.{h,m}'
  spec.dependency 'React-Core'
  spec.dependency 'React-RCTImage'
end
