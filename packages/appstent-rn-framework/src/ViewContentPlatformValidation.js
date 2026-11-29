// Shared by Authoring and AppstentRN. Sync the RN copy with the validator generator.
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const pointer = (path, key) => path + "/" + String(key).replace(/~/g, "~0").replace(/\//g, "~1");
const platforms = ["ios", "android"];
const aliases = {
  textAlignment: "text_alignment",
  percentWidth: "percent_width",
  percentHeight: "percent_height",
  minWidth: "min_width",
  maxWidth: "max_width",
  minHeight: "min_height",
  maxHeight: "max_height",
  overlayView: "overlay_view",
};

// Only known schema objects are validated. Provider payloads resolve at runtime.
const children = {
  viewContent: {
    views: "viewContent", toolbarViews: "viewContent", triggerView: "viewContent",
    overlayView: "viewContent", overlay_view: "viewContent", label: "viewContent",
    content: "viewContent", sections: "listSection", tabs: "tab",
    shadow: "shadow", blur: "blur", visibility: "visibilityRule",
    rows: "gridItem", columns: "gridItem",
  },
  listSection: { views: "viewContent" },
  tab: { icon: "viewContent", tabContent: "viewContent" },
  shadow: {}, blur: {}, visibilityRule: {}, gridItem: {},
};

const reserved = key => key === "nodeId" || key === "schemaVersion";
const isPlatformKey = key => key.startsWith("ios:") || key.startsWith("android:");
const canonicalProperty = key => Object.keys(aliases).find(candidate => aliases[candidate] === key) ?? key;

function propertySource(object, key, platform, legacy = has(aliases, key) ? aliases[key] : undefined) {
  const candidates = legacy ? [key, legacy] : [key];
  const prefixes = platform && !reserved(key) ? [platform + ":", ""] : [""];
  for (const prefix of prefixes) {
    for (const candidate of candidates) {
      const source = prefix + candidate;
      if (has(object, source)) return source;
    }
  }
  return undefined;
}

function resolvePlatformValue(value, platform) {
  if (Array.isArray(value)) return value.map(entry => resolvePlatformValue(entry, platform));
  if (!isObject(value)) return value;

  const keys = new Set(Object.keys(value).filter(key => !isPlatformKey(key)));
  if (platform) {
    const prefix = platform + ":";
    for (const key of Object.keys(value)) {
      if (key.startsWith(prefix) && key.length > prefix.length && !reserved(key.slice(prefix.length))) {
        keys.add(key.slice(prefix.length));
      }
    }
  }
  for (const [canonical, legacy] of Object.entries(aliases)) {
    if (keys.has(legacy)) keys.add(canonical);
    if (keys.has(canonical)) keys.add(legacy);
  }
  const entries = [...keys].map(key => {
    const source = propertySource(value, canonicalProperty(key), platform);
    return [key, resolvePlatformValue(value[source], platform)];
  });
  return Object.fromEntries(entries);
}

function project(value, shape, platform, propertyKeys, path, authoredPath, overrides) {
  if (Array.isArray(value)) {
    return value.map((entry, index) =>
      project(entry, shape, platform, propertyKeys, pointer(path, index), pointer(authoredPath, index), overrides));
  }
  if (!isObject(value)) return value;

  const result = { ...value };
  const prefix = platform + ":";
  for (const key of propertyKeys[shape]) {
    if (reserved(key) || key.includes(":")) continue;
    const source = propertySource(value, canonicalProperty(key), platform);
    const override = source?.startsWith(prefix) ? source : undefined;
    const child = has(children[shape], key) ? children[shape][key] : undefined;
    const sourceKey = override ?? key;
    const keyPath = pointer(path, key);
    const sourcePath = pointer(authoredPath, sourceKey);
    if (override) overrides.set(keyPath, sourcePath);
    if (override && value[sourceKey] === null) {
      // Clearing an optional field is valid. Required fields still need a value.
      delete result[key];
    } else if (has(value, sourceKey) && (override || child)) {
      result[key] = child ? project(value[sourceKey], child, platform, propertyKeys, keyPath, sourcePath, overrides)
        : value[sourceKey];
    }
  }
  return result;
}

function authoredPointer(path, overrides) {
  let prefix = path;
  while (prefix) {
    if (overrides.has(prefix)) return overrides.get(prefix) + path.slice(prefix.length);
    prefix = prefix.slice(0, prefix.lastIndexOf("/"));
  }
  return path;
}

function platformPropertyKeys(definitions) {
  return Object.fromEntries(Object.keys(children).map(shape => [shape, Object.keys(definitions[shape].properties)]));
}

function versionedNodeSchema(schema) {
  const { definitions } = schema;
  const { viewContent, typeSpecificViewContent } = definitions;
  // Validate one view at a time. Following the full schema's overlapping
  // recursive refs for each profile multiplies work with nesting depth.
  return {
    ...viewContent,
    $id: "https://appstent.com/schemas/versioned-view-content-node.json",
    allOf: [{ $ref: "#/definitions/versionedViewContentRules" }],
    definitions: {
      ...definitions,
      viewContent: { type: "object" },
      versionedViewContent: { type: "object" },
      typeSpecificViewContent: {
        allOf: typeSpecificViewContent.oneOf.flatMap(({ properties }) => properties ? [{
          if: { required: ["type"], properties: { type: properties.type } },
          then: { properties },
        }] : []),
      },
    },
  };
}

function versionedContentIssues(document, propertyKeys, validateNode) {
  const issues = [];
  const reported = new Set();

  function collect(value, shape, path, errors) {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => collect(entry, shape, pointer(path, index), errors));
    } else if (isObject(value)) {
      if (shape === "viewContent") {
        for (const error of validateNode(value)) {
          errors.push({ ...error, instancePath: path + error.instancePath });
        }
      }
      for (const [key, childShape] of Object.entries(children[shape])) {
        if (has(value, key)) collect(value[key], childShape, pointer(path, key), errors);
      }
    }
    return errors;
  }

  function add(errors, basePath, overrides) {
    for (const error of errors) {
      if (error.keyword === "if" || error.keyword === "oneOf") continue;
      const missing = error.missingProperty && pointer(error.instancePath, error.missingProperty);
      const instancePath = authoredPointer(missing && overrides.has(missing) ? missing : error.instancePath, overrides);
      const path = basePath + instancePath;
      const key = JSON.stringify([path, error.keyword, error.message]);
      if (!reported.has(key)) {
        reported.add(key);
        issues.push({ instancePath: path, keyword: error.keyword, message: error.message });
      }
    }
  }

  function visit(value, shape, path) {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, shape, pointer(path, index)));
    } else if (isObject(value) && shape === "viewContent" && has(value, "schemaVersion")) {
      const rawIssues = collect(value, shape, "", []);
      add(rawIssues, path, new Map());
      if (rawIssues.length) return;

      for (const platform of platforms) {
        const overrides = new Map();
        const projected = project(value, shape, platform, propertyKeys, "", "", overrides);
        if (!overrides.size) continue;
        add(collect(projected, shape, "", []), path, overrides);
      }
    } else if (isObject(value)) {
      for (const [key, childShape] of Object.entries(children[shape])) {
        for (const source of [key, ...platforms.map(platform => platform + ":" + key)]) {
          if (has(value, source)) visit(value[source], childShape, pointer(path, source));
        }
      }
    }
  }

  visit(document, "viewContent", "");
  return issues;
}

module.exports = { canonicalProperty, platformPropertyKeys, propertySource, resolvePlatformValue, versionedContentIssues, versionedNodeSchema };
