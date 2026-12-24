/** Remove legacy uniqueness from the contact fields while preserving unrelated indexes. */
export async function dropUniqueContactIndexes(collection) {
    for (const index of await collection.indexes()) {
        const fields = Object.keys(index.key);
        if (!index.unique || fields.length !== 1 || !['phone', 'authPhone'].includes(fields[0])) continue;
        try {
            await collection.dropIndex(index.name);
        } catch (error) {
            if (error.code !== 27) throw error; // Another instance already removed this index.
        }
    }
}
