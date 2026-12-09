require 'xcodeproj'

path = File.expand_path('../RN3Fixture.xcodeproj', __dir__)
framework = ENV['APPSTENT_RN_HOST_FRAMEWORK'] == '1'
sources = %w[FixtureRuntime.m FixtureMedia.m FixturePager.m]
resources = ['main.jsbundle'] + %w[MaterialIcons.ttf MaterialIcons.json].map { |name| "build/media/#{name}" }
resources << 'build/media/appstent-rn7-snapshot-probe.mp4' if framework
unless framework
  sources << 'FixtureApp.swift'
  resources += ['documents.json'] + %w[left_r1.mp4 right_r1.mp4 left_r2.mp4].map { |name| "build/media/#{name}" }
end

def add_missing_files(project, target, sources, resources)
  missing_sources = sources.reject { |name| project.files.any? { |file| file.path == name } }
  missing_resources = resources.reject { |name| project.files.any? { |file| file.path == name } }
  target.add_file_references(missing_sources.map { |name| project.main_group.new_file(name) })
  target.add_resources(missing_resources.map { |name| project.main_group.new_file(name) })
end

if File.exist?(path)
  project = Xcodeproj::Project.open(path)
  target = project.targets.find { |candidate| candidate.name == 'RN3Fixture' }
  abort 'Use separate build directories for the app and framework' if framework != (target.product_type == 'com.apple.product-type.framework')
  add_missing_files(project, target, sources, resources)
  project.save
  exit
end

project = Xcodeproj::Project.new(path)
target = project.new_target(framework ? :framework : :application, 'RN3Fixture', :osx, '26.0')
add_missing_files(project, target, sources, resources)
project.main_group.new_file('FixtureRuntime.h')

target.build_configurations.each do |config|
  config.build_settings.merge!(
    'ARCHS' => 'arm64',
    'CLANG_ENABLE_OBJC_ARC' => 'YES',
    'CODE_SIGN_IDENTITY' => '-',
    'GENERATE_INFOPLIST_FILE' => 'YES',
    'PRODUCT_BUNDLE_IDENTIFIER' => 'com.appstent.rn3fixture',
    'SWIFT_OBJC_BRIDGING_HEADER' => 'FixtureRuntime.h',
    'SWIFT_VERSION' => '5.0'
  )
  if framework
    config.build_settings.merge!(
      'PRODUCT_NAME' => 'AppstentRNPreview',
      'PRODUCT_BUNDLE_IDENTIFIER' => 'com.appversation.AppstentRNPreview',
      'MARKETING_VERSION' => '0.0.10',
      'CURRENT_PROJECT_VERSION' => '1',
      'LD_RUNPATH_SEARCH_PATHS' => '$(inherited) @executable_path/../Frameworks'
    )
  end
end

scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(target, nil)
scheme.save_as(path, 'RN3Fixture', true)
project.save
