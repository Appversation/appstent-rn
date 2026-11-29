export interface CustomContentDataProvider {
    stringForFieldName(fieldName: string): string | undefined;
    /** Return false to hide a descriptor bound to this field. */
    visibilityForFieldName?(fieldName: string): boolean | undefined;
}
