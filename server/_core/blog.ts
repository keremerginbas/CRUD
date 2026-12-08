blog: router({
  list: publicProcedure.query(async () => {
    return getAllBlogPosts();
  }),
  
  bySlug: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ input }) => {
      const post = await getBlogPostBySlug(input.slug);
      if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "Blog yazısı bulunamadı" });
      return post;
    }),
  // ... create, update, delete
})
